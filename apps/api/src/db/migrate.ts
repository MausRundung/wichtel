import { ensureDatabase, runMigrations } from './bootstrap';
import { pool } from './client';

await ensureDatabase();
await runMigrations();
await pool.end();
console.log('Datenbank bereit.');
