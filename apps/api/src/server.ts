import { buildServer } from './app';
import { ensureDatabase, runMigrations } from './db/bootstrap';
import { pool } from './db/client';
import { env } from './env';
import { startOutboxWorker } from './modules/notifications/worker';
import { disconnectAllSockets, initRealtime } from './realtime/socket';

await ensureDatabase();
await runMigrations();

const app = await buildServer();
initRealtime(app.server);
await app.listen({ port: env.PORT, host: '0.0.0.0' });
const stopWorker = await startOutboxWorker();

app.log.info(`API bereit auf Port ${env.PORT}`);

let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    stopWorker();
    disconnectAllSockets();
    try {
      await app.close();
    } finally {
      await pool.end();
      process.exit(0);
    }
  });
}
