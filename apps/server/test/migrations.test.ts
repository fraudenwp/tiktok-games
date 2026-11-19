import path from 'node:path';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { createDb, runMigrations } from '../src/db/client';

const url = process.env.TEST_DATABASE_URL;
const migrationsDir = path.resolve(import.meta.dirname, '../drizzle');

/** Needs a Postgres server: TEST_DATABASE_URL=postgres://... pnpm test:db (CI runs it with a service container). */
describe.skipIf(!url)('migrations', () => {
  it('apply from scratch to an empty database, concurrently and idempotently', async () => {
    const admin = new pg.Pool({ connectionString: url });
    const name = `canli_migtest_${Date.now()}`;
    await admin.query(`create database ${name}`);
    const target = new URL(url!);
    target.pathname = `/${name}`;
    const { pool } = createDb(target.toString(), false);
    try {
      // Two "instances" at once: the advisory lock must serialize them.
      await Promise.all([runMigrations(pool, migrationsDir), runMigrations(pool, migrationsDir)]);
      await runMigrations(pool, migrationsDir);
      const { rows } = await pool.query(
        "select table_name from information_schema.tables where table_schema = 'public' order by table_name",
      );
      expect(rows.map((r) => r.table_name)).toEqual([
        'account_game_configs',
        'accounts',
        'admin_users',
        'game_state_snapshots',
        'leaderboard_entries',
        'matches',
      ]);
    } finally {
      await pool.end();
      await admin.query(`drop database ${name}`);
      await admin.end();
    }
  }, 30_000);
});
