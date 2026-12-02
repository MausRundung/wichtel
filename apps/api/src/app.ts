import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import Fastify from 'fastify';
import { sql } from 'drizzle-orm';
import { ZodError } from 'zod';
import { db } from './db/client';
import { env } from './env';
import { ApiError, forbidden } from './lib/errors';
import { assignmentRoutes } from './modules/assignments';
import { authRoutes } from './modules/auth';
import { drawRoutes } from './modules/draw';
import { exclusionRoutes } from './modules/exclusions';
import { guestRoutes } from './modules/guest';
import { groupRoutes } from './modules/groups';
import { joinRoutes } from './modules/join';
import { participantRoutes } from './modules/participants';
import { authHook } from './plugins/auth';
import { io } from './realtime/socket';

export async function buildServer() {
  const app = Fastify({
    logger: {
      level: 'info',
      redact: ['req.headers.cookie', 'req.headers.authorization'],
    },
    trustProxy: env.TRUST_PROXY,
    disableRequestLogging: true,
  });

  app.addHook('onResponse', async (req, reply) => {
    app.log.info(
      {
        method: req.method,
        route: req.routeOptions?.url ?? 'unmatched',
        statusCode: reply.statusCode,
        responseTime: reply.elapsedTime,
      },
      'request completed',
    );
  });

  await app.register(cookie);
  await app.register(rateLimit, {
    global: true,
    max: 300,
    timeWindow: '1 minute',
  });

  app.decorateRequest('auth', null);

  app.addHook('onRequest', async (req) => {
    if (env.NODE_ENV !== 'production') return;
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return;
    const origin = req.headers.origin;
    if (!origin) return;
    const allowed = new URL(env.PUBLIC_BASE_URL).origin;
    if (origin !== allowed) throw forbidden('Ungültige Herkunft.');
  });

  app.addHook('onRequest', authHook);

  app.setErrorHandler((error, req, reply) => {
    if (error instanceof ApiError) {
      return reply.status(error.status).send({
        error: { code: error.code, message: error.message, details: error.details },
      });
    }
    if (error instanceof ZodError) {
      return reply.status(400).send({
        error: {
          code: 'VALIDATION',
          message: error.issues[0]?.message ?? 'Ungültige Eingabe.',
          details: error.issues,
        },
      });
    }
    const statusCode = (error as { statusCode?: number }).statusCode;
    if (statusCode === 429) {
      return reply.status(429).send({
        error: { code: 'RATE_LIMITED', message: 'Zu viele Anfragen. Kurz warten.' },
      });
    }
    if (statusCode && statusCode >= 400 && statusCode < 500) {
      return reply.status(statusCode).send({
        error: {
          code: 'VALIDATION',
          message: error instanceof Error ? error.message : 'Ungültige Anfrage.',
        },
      });
    }
    req.log.error(error);
    return reply.status(500).send({
      error: { code: 'INTERNAL', message: 'Interner Fehler.' },
    });
  });

  app.get('/api/health', async (_req, reply) => {
    try {
      await db.execute(sql`select 1`);
      return { ok: true, at: new Date().toISOString(), socket: io !== null };
    } catch {
      return reply.status(503).send({
        ok: false,
        at: new Date().toISOString(),
        socket: io !== null,
      });
    }
  });

  await app.register(authRoutes, { prefix: '/api' });
  await app.register(groupRoutes, { prefix: '/api' });
  await app.register(participantRoutes, { prefix: '/api' });
  await app.register(joinRoutes, { prefix: '/api' });
  await app.register(exclusionRoutes, { prefix: '/api' });
  await app.register(drawRoutes, { prefix: '/api' });
  await app.register(assignmentRoutes, { prefix: '/api' });
  await app.register(guestRoutes, { prefix: '/api' });

  return app;
}
