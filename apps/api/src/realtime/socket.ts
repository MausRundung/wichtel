import type { Server as HttpServer } from 'node:http';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { Server, type Socket } from 'socket.io';
import { db } from '../db/client';
import { participants, sessions } from '../db/schema';
import { env } from '../env';
import { hashToken } from '../lib/tokens';

export let io: Server | null = null;

type SocketContext = { userId: string; sessionId: string; expiresAt: Date };

function readCookie(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) {
      try {
        return decodeURIComponent(rest.join('='));
      } catch {
        return null;
      }
    }
  }
  return null;
}

async function resolveContext(socket: Socket): Promise<SocketContext | null> {
  const raw = readCookie(socket.handshake?.headers?.cookie, env.COOKIE_NAME);
  if (!raw || raw.length > 200) return null;

  const rows = await db
    .select()
    .from(sessions)
    .where(
      and(
        eq(sessions.tokenHash, hashToken(raw)),
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, new Date()),
      ),
    )
    .limit(1);
  const session = rows[0];
  return session
    ? { userId: session.userId, sessionId: session.id, expiresAt: session.expiresAt }
    : null;
}

export function initRealtime(httpServer: HttpServer): void {
  const publicOrigin = new URL(env.PUBLIC_BASE_URL).origin;
  io = new Server(httpServer, {
    path: '/socket.io',
    maxHttpBufferSize: 10_000,
    allowRequest: (req, callback) => {
      const origin = req.headers.origin;
      if (origin && origin !== publicOrigin) {
        callback('UNAUTHORIZED', false);
        return;
      }
      callback(null, true);
    },
  });

  io.use(async (socket, next) => {
    try {
      const context = await resolveContext(socket);
      if (!context) {
        next(new Error('UNAUTHORIZED'));
        return;
      }
      socket.data.context = context;
      next();
    } catch {
      next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', async (socket) => {
    const context = socket.data.context as SocketContext;
    try {
      const remaining = context.expiresAt.getTime() - Date.now();
      if (remaining <= 0) {
        socket.disconnect(true);
        return;
      }
      // setTimeout caps at ~24.8 days; the reconnect re-checks a slid session.
      const timer = setTimeout(
        () => socket.disconnect(true),
        Math.min(remaining, 2_147_483_647),
      );
      socket.once('disconnect', () => clearTimeout(timer));
      socket.join(`user:${context.userId}`);
      socket.join(`session:${context.sessionId}`);
      const rows = await db
        .select({ groupId: participants.groupId })
        .from(participants)
        .where(eq(participants.userId, context.userId));
      for (const row of rows) socket.join(`group:${row.groupId}`);
    } catch {
      socket.disconnect(true);
    }
  });
}

export function joinUserToGroup(userId: string, groupId: string): void {
  io?.in(`user:${userId}`).socketsJoin(`group:${groupId}`);
}

export function leaveUserFromGroup(userId: string, groupId: string): void {
  io?.in(`user:${userId}`).socketsLeave(`group:${groupId}`);
}

export function disconnectSessionSockets(sessionId: string): void {
  io?.in(`session:${sessionId}`).disconnectSockets(true);
}

export function disconnectAllSockets(): void {
  io?.disconnectSockets(true);
}
