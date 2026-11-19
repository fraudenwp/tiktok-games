import { existsSync } from 'node:fs';
import fastifyCookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import { eq } from 'drizzle-orm';
import Fastify from 'fastify';
import { ensureAdmin, registerAuth } from './auth';
import { registerAvatar } from './avatar';
import { createDb, runMigrations } from './db/client';
import { accounts } from './db/schema';
import { loadDotEnv, readEnv } from './env';
import { loadGames, toLogger } from './games';
import { createIo } from './io';
import { registerApi } from './routes/api';
import { RuntimeManager } from './runtime/runtime-manager';

loadDotEnv();
const env = readEnv();
const dev = env.NODE_ENV !== 'production';

const app = Fastify({
  logger: { level: env.LOG_LEVEL },
  trustProxy: true,
  bodyLimit: 1024 * 1024,
  // Healthchecks hit /readyz every few seconds; per-request logs would drown everything else.
  disableRequestLogging: true,
});

const { pool, db } = createDb(env.DATABASE_URL, env.DATABASE_SSL);
const games = await loadGames();
let ready = false;

app.get('/healthz', async () => ({ ok: true }));
app.get('/readyz', async (_req, reply) => {
  if (!ready) return reply.code(503).send({ ok: false, reason: 'starting' });
  try {
    await pool.query('select 1');
    return { ok: true };
  } catch {
    return reply.code(503).send({ ok: false, reason: 'database' });
  }
});
app.addHook('onRequest', async (req, reply) => {
  if (!ready && req.url.startsWith('/api/')) return reply.code(503).send({ error: 'Sunucu başlıyor, birazdan tekrar deneyin' });
});

await app.register(fastifyCookie, { secret: env.SESSION_SECRET });
registerAuth(app, db, { secureCookie: env.PUBLIC_BASE_URL.startsWith('https://') });
registerAvatar(app, env.CACHE_DIR);

let manager: RuntimeManager | undefined;
const hub = createIo(app, db, (id) => manager?.get(id), dev);
manager = new RuntimeManager({
  db,
  games,
  log: toLogger(app.log),
  toOverlay: hub.toOverlay,
  toAdmin: hub.toAdmin,
  maxActive: env.MAX_ACTIVE_ACCOUNTS,
  eulerApiKey: env.EULER_API_KEY,
  debugRawEvents: env.DEBUG_RAW_EVENTS,
  logDir: env.LOG_DIR,
  accountLog: (a) => toLogger(app.log.child({ account: a.tiktokUsername })),
});
const runtimes = manager;
registerApi(app, { db, games, manager: runtimes, hub, publicBaseUrl: env.PUBLIC_BASE_URL });

// Production: the built admin panel + overlay are served from the same container.
if (existsSync(env.WEB_DIST_DIR)) {
  await app.register(fastifyStatic, { root: env.WEB_DIST_DIR, index: ['index.html'] });
  app.get('/o/:token', (_req, reply) => reply.sendFile('overlay.html'));
} else if (!dev) {
  app.log.warn(`web build not found at ${env.WEB_DIST_DIR}`);
}

const statusTimer = setInterval(() => {
  runtimes.syncLive();
  hub.broadcastStatus(runtimes.statuses());
}, 1000);

await app.listen({ host: '0.0.0.0', port: env.PORT });
await runMigrations(pool, env.MIGRATIONS_DIR);
if (await ensureAdmin(db, env.ADMIN_EMAIL, env.ADMIN_PASSWORD)) app.log.info(`admin user created: ${env.ADMIN_EMAIL}`);
await runtimes.restoreAll(await db.select().from(accounts).where(eq(accounts.isActive, true)));
ready = true;
app.log.info(`ready: ${games.size} games, ${runtimes.statuses().length} active accounts`);

let closing = false;
async function shutdown(signal: string, exitCode = 0) {
  if (closing) return;
  closing = true;
  ready = false;
  app.log.info(`${signal} received, shutting down`);
  setTimeout(() => process.exit(1), 15_000).unref();
  clearInterval(statusTimer);
  try {
    await runtimes.shutdown();
    hub.close();
    await app.close();
    await pool.end();
  } catch (err) {
    app.log.error(err, 'shutdown failed');
  }
  process.exit(exitCode);
}
process.once('SIGTERM', () => void shutdown('SIGTERM'));
process.once('SIGINT', () => void shutdown('SIGINT'));
// A stray rejected promise (e.g. a third-party library) must not take every account's live game down.
process.on('unhandledRejection', (err) => app.log.error({ err }, 'unhandled rejection'));
// A thrown exception leaves the process in an unknown state: save the games and exit; the container restarts it.
process.on('uncaughtException', (err) => {
  app.log.fatal({ err }, 'uncaught exception');
  void shutdown('uncaughtException', 1);
});
