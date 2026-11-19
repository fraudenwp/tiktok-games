import { loadDotEnv, readEnv } from '../env';
import { createDb, runMigrations } from './client';

loadDotEnv();
const env = readEnv();
const { pool } = createDb(env.DATABASE_URL, env.DATABASE_SSL);
try {
  await runMigrations(pool, env.MIGRATIONS_DIR);
  console.log(`migrations applied from ${env.MIGRATIONS_DIR}`);
} catch (err) {
  console.error('migration failed', err);
  process.exitCode = 1;
} finally {
  await pool.end();
}
