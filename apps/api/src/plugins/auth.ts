import { and, eq, gt, isNull } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import { db } from '../db/client';
import { sessions, users } from '../db/schema';
import { env } from '../env';
import { unauthorized } from '../lib/errors';
import { hashToken } from '../lib/tokens';

export type AuthContext = {
  user: { id: string; email: string; displayName: string };
  sessionId: string;
};

declare module 'fastify' {
  interface FastifyRequest {
    auth: AuthContext | null;
  }
}

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export async function authHook(req: FastifyRequest): Promise<void> {
  const raw = req.cookies?.[env.COOKIE_NAME];
  if (!raw || raw.length > 200) return;

  const rows = await db
    .select({ session: sessions, user: users })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(
      and(
        eq(sessions.tokenHash, hashToken(raw)),
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, new Date()),
      ),
    )
    .limit(1);

  const row = rows[0];
  if (!row) return;

  req.auth = {
    user: {
      id: row.user.id,
      email: row.user.email,
      displayName: row.user.displayName,
    },
    sessionId: row.session.id,
  };

  if (row.session.expiresAt.getTime() - Date.now() < 29 * 24 * 60 * 60 * 1000) {
    await db
      .update(sessions)
      .set({ expiresAt: new Date(Date.now() + THIRTY_DAYS_MS), lastSeenAt: new Date() })
      .where(eq(sessions.id, row.session.id));
  }
}

export function requireUser(req: FastifyRequest): AuthContext {
  if (!req.auth) throw unauthorized();
  return req.auth;
}
