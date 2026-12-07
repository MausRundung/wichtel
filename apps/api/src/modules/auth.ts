import type { FastifyPluginAsync } from 'fastify';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { cleanText, requestCodeSchema, verifyCodeSchema } from '@wichteln/shared';
import { db } from '../db/client';
import { loginCodes, participants, sessions, users } from '../db/schema';
import { env, isDev } from '../env';
import { audit } from '../lib/audit';
import { ApiError } from '../lib/errors';
import { newId } from '../lib/ids';
import { hashToken, newLoginCode, newToken, safeEqualHex } from '../lib/tokens';
import { requireUser } from '../plugins/auth';
import { emitGroup, emitUser } from '../realtime/emit';
import { disconnectSessionSockets, joinUserToGroup } from '../realtime/socket';
import { enqueueEmail } from './notifications/outbox';
import { participantCount } from './groups';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

const RATE_LIMIT_BYPASS_EMAILS = new Set(
  (env.AUTH_RATE_LIMIT_BYPASS_EMAILS ?? '')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean),
);

function displayNameFromEmail(email: string): string {
  const local = email.split('@')[0] ?? 'Wichtel';
  const words = local
    .replace(/[._-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1));
  return (cleanText(words.join(' ')) || 'Wichtel').slice(0, 80);
}

export const authRoutes: FastifyPluginAsync = async (app) => {
  const requestCodeIpLimit = app.rateLimit({ max: 10, timeWindow: '1 hour' });

  app.post(
    '/auth/request-code',
    { config: { rateLimit: false } },
    async (req, reply) => {
      const { email } = requestCodeSchema.parse(req.body);
      const bypassRateLimit = RATE_LIMIT_BYPASS_EMAILS.has(email);

      if (!bypassRateLimit) {
        await requestCodeIpLimit.call(app, req, reply);
        if (reply.raw.headersSent) return reply;

        const recent = await db
          .select()
          .from(loginCodes)
          .where(eq(loginCodes.email, email))
          .orderBy(desc(loginCodes.createdAt))
          .limit(3);
        const fifteenMinutesAgo = Date.now() - 15 * 60 * 1000;
        const recentCount = recent.filter(
          (row) => row.createdAt.getTime() > fifteenMinutesAgo,
        ).length;
        if (recentCount >= 3) {
          throw new ApiError(429, 'RATE_LIMITED', 'Zu viele Codes angefordert. Kurz warten.');
        }
      }

      const code = newLoginCode();
      await db
        .update(loginCodes)
        .set({ consumedAt: new Date() })
        .where(and(eq(loginCodes.email, email), isNull(loginCodes.consumedAt)));
      await db.insert(loginCodes).values({
        id: newId(),
        email,
        codeHash: hashToken(`${email}:${code}`),
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      });
      await enqueueEmail({ to: email, template: 'LOGIN_CODE', payload: { code } });

      return { ok: true, ...(isDev ? { devCode: code } : {}) };
    },
  );

  app.post(
    '/auth/verify',
    { config: { rateLimit: { max: 20, timeWindow: '15 minutes' } } },
    async (req, reply) => {
      const { email, code } = verifyCodeSchema.parse(req.body);

      const rows = await db
        .select()
        .from(loginCodes)
        .where(and(eq(loginCodes.email, email), isNull(loginCodes.consumedAt)))
        .orderBy(desc(loginCodes.createdAt))
        .limit(1);
      const record = rows[0];
      if (!record) {
        throw new ApiError(400, 'CODE_INVALID', 'Code ungültig oder abgelaufen.');
      }
      if (record.expiresAt.getTime() < Date.now()) {
        throw new ApiError(400, 'CODE_INVALID', 'Code ist abgelaufen. Neuen Code anfordern.');
      }
      if (record.attempts >= 5) {
        throw new ApiError(429, 'RATE_LIMITED', 'Zu viele Versuche. Neuen Code anfordern.');
      }
      if (!safeEqualHex(record.codeHash, hashToken(`${email}:${code}`))) {
        const attempts = record.attempts + 1;
        await db
          .update(loginCodes)
          .set({
            attempts,
            ...(attempts >= 5 ? { consumedAt: new Date() } : {}),
          })
          .where(eq(loginCodes.id, record.id));
        throw new ApiError(400, 'CODE_INVALID', 'Code stimmt nicht.');
      }

      await db
        .update(loginCodes)
        .set({ consumedAt: new Date() })
        .where(eq(loginCodes.id, record.id));

      let user = (await db.select().from(users).where(eq(users.email, email)).limit(1))[0];
      if (!user) {
        const created = {
          id: newId(),
          email,
          emailVerifiedAt: new Date(),
          displayName: displayNameFromEmail(email),
        };
        await db.insert(users).values(created);
        user = (await db.select().from(users).where(eq(users.id, created.id)).limit(1))[0]!;
      } else if (!user.emailVerifiedAt) {
        await db
          .update(users)
          .set({ emailVerifiedAt: new Date(), updatedAt: new Date() })
          .where(eq(users.id, user.id));
      }

      const unclaimed = await db
        .select()
        .from(participants)
        .where(and(eq(participants.email, email), isNull(participants.userId)));
      let linked = 0;
      for (const participant of unclaimed) {
        const alreadyMember = await db
          .select()
          .from(participants)
          .where(
            and(
              eq(participants.groupId, participant.groupId),
              eq(participants.userId, user.id),
            ),
          )
          .limit(1);
        if (alreadyMember[0]) continue;
        await db
          .update(participants)
          .set({
            userId: user.id,
            joinedAt: participant.joinedAt ?? new Date(),
            updatedAt: new Date(),
          })
          .where(eq(participants.id, participant.id));
        emitGroup(participant.groupId, 'participants.changed', {
          groupId: participant.groupId,
          count: await participantCount(participant.groupId),
        });
        joinUserToGroup(user.id, participant.groupId);
        await audit({
          groupId: participant.groupId,
          actorKind: 'USER',
          actorParticipantId: participant.id,
          action: 'participant.claimed',
          targetType: 'participant',
          targetId: participant.id,
        });
        linked += 1;
      }
      if (linked > 0) {
        emitUser(user.id, 'memberships.changed', { userId: user.id });
      }

      const raw = newToken();
      await db.insert(sessions).values({
        id: newId(),
        userId: user.id,
        tokenHash: hashToken(raw),
        userAgent: String(req.headers['user-agent'] ?? '').slice(0, 255) || null,
        expiresAt: new Date(Date.now() + THIRTY_DAYS_MS),
      });
      reply.setCookie(env.COOKIE_NAME, raw, {
        httpOnly: true,
        sameSite: 'lax',
        secure: env.COOKIE_SECURE,
        path: '/',
        maxAge: THIRTY_DAYS_MS / 1000,
      });

      return {
        user: { id: user.id, email: user.email, displayName: user.displayName },
      };
    },
  );

  app.post('/auth/logout', async (req, reply) => {
    if (req.auth) {
      await db
        .update(sessions)
        .set({ revokedAt: new Date() })
        .where(eq(sessions.id, req.auth.sessionId));
      disconnectSessionSockets(req.auth.sessionId);
    }
    reply.clearCookie(env.COOKIE_NAME, { path: '/' });
    return { ok: true };
  });

  app.get('/auth/me', async (req) => {
    const { user } = requireUser(req);
    return { user };
  });
};
