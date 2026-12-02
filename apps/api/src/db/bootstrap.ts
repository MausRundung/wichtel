import path from 'node:path';
import mysql from 'mysql2/promise';
import { migrate } from 'drizzle-orm/mysql2/migrator';
import { env } from '../env';
import { parseDatabaseUrl } from './client';

export async function ensureDatabase(): Promise<void> {
  const config = parseDatabaseUrl(env.DATABASE_URL);
  if (!/^[A-Za-z0-9_]+$/.test(config.database)) {
    throw new Error(`Ungültiger Datenbankname: ${config.database}`);
  }
  const connection = await mysql.createConnection({
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
  });
  try {
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${config.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
  } finally {
    await connection.end();
  }
}

export async function runMigrations(): Promise<void> {
  const { db } = await import('./client');
  await migrate(db, { migrationsFolder: path.join(process.cwd(), 'drizzle') });
}
