import mysql from 'mysql2/promise';
import { drizzle } from 'drizzle-orm/mysql2';
import { env } from '../env';
import * as schema from './schema';

export function parseDatabaseUrl(raw: string) {
  const url = new URL(raw);
  return {
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.replace(/^\//, '')),
  };
}

const { database, ...connection } = parseDatabaseUrl(env.DATABASE_URL);

export const pool = mysql.createPool({
  ...connection,
  database,
  timezone: 'Z',
  waitForConnections: true,
  connectionLimit: 10,
  charset: 'utf8mb4',
});

pool.on('connection', (connection) => {
  void connection.query("SET time_zone = '+00:00'");
});

export const db = drizzle(pool, { schema, mode: 'default' });

export type DbExecutor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];
