import { randomBytes } from 'node:crypto';
import { BASE_COMMANDS, resolveConfig, type SimInput } from '@canli/core';
import { and, desc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireAdmin } from '../auth';
import type { Db } from '../db/client';
import { accountGameConfigs, accounts, matches, type Account } from '../db/schema';
import { DEFAULT_GAME_ID, type GameCatalog } from '../games';
import { HttpError } from '../http-error';
import type { IoHub } from '../io';
import { readLeaderboard } from '../runtime/game-store';
import { DEFAULT_ROTATION } from '../runtime/rotation';
import type { RuntimeManager } from '../runtime/runtime-manager';

export interface ApiDeps {
  db: Db;
  games: GameCatalog;
  manager: RuntimeManager;
  hub: IoHub;
  publicBaseUrl: string;
}

const newToken = () => randomBytes(24).toString('base64url');

const username = z
  .string()
  .trim()
  .transform((s) => s.replace(/^@/, '').toLowerCase())
  .pipe(z.string().regex(/^[a-z0-9._]{2,24}$/, 'Geçersiz TikTok kullanıcı adı'));

const simUser = z
  .object({
    userId: z.string().max(64).optional(),
    uniqueId: z.string().max(64).optional(),
    nickname: z.string().max(64).optional(),
    avatarUrl: z.string().max(500).optional(),
  })
  .optional();

const simInput = z.discriminatedUnion('type', [
  z.object({ type: z.literal('chat'), user: simUser, comment: z.string().min(1).max(300) }),
  z.object({
    type: z.literal('gift'),
    user: simUser,
    coins: z.number().int().min(1).max(100_000),
    repeatCount: z.number().int().min(1).max(200).optional(),
    giftName: z.string().max(40).optional(),
  }),
  z.object({ type: z.literal('like'), user: simUser, count: z.number().int().min(1).max(10_000) }),
  z.object({ type: z.enum(['follow', 'share', 'join']), user: simUser }),
]);

function parse<T>(schema: z.ZodType<T>, data: unknown): T {
  const r = schema.safeParse(data);
  if (!r.success) throw new HttpError(400, r.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; '));
  return r.data;
}

export function registerApi(app: FastifyInstance, deps: ApiDeps) {
  const { db, games, manager, hub } = deps;

  const present = (a: Account) => ({
    id: a.id,
    tiktokUsername: a.tiktokUsername,
    displayName: a.displayName,
    activeGameId: a.activeGameId,
    isActive: a.isActive,
    tiktokEnabled: a.tiktokEnabled,
    rotation: a.rotation ?? DEFAULT_ROTATION,
    overlayUrl: `${deps.publicBaseUrl.replace(/\/$/, '')}/o/${a.overlayToken}`,
    createdAt: a.createdAt,
  });

  async function load(id: string): Promise<Account> {
    if (!z.string().uuid().safeParse(id).success) throw new HttpError(404, 'Hesap bulunamadı');
    const [a] = await db.select().from(accounts).where(eq(accounts.id, id)).limit(1);
    if (!a) throw new HttpError(404, 'Hesap bulunamadı');
    return a;
  }

  async function update(id: string, values: Partial<typeof accounts.$inferInsert>): Promise<Account> {
    await load(id);
    const [a] = await db
      .update(accounts)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(accounts.id, id))
      .returning();
    return a;
  }

  const gameOf = (gameId: string) => {
    const def = games.get(gameId);
    if (!def) throw new HttpError(400, `Bilinmeyen oyun: ${gameId}`);
    return def;
  };

  app.register(async (api) => {
    api.addHook('preHandler', requireAdmin(app));
    api.setErrorHandler((err, _req, reply) => {
      if (err instanceof HttpError) return reply.code(err.status).send({ error: err.message });
      const e = err as { code?: string; cause?: { code?: string }; statusCode?: number; message?: string };
      if ((e.cause?.code ?? e.code) === '23505') return reply.code(409).send({ error: 'Bu kayıt zaten var' });
      const status = e.statusCode ?? 500;
      if (status >= 500) app.log.error(err);
      return reply.code(status).send({ error: status >= 500 ? 'Sunucu hatası' : e.message });
    });

    api.get('/api/games', async () =>
      [...games.values()].map((g) => ({
        id: g.id,
        name: g.name,
        description: g.description,
        version: g.version,
        jsonSchema: z.toJSONSchema(g.configSchema, { unrepresentable: 'any' }),
        defaultConfig: g.defaultConfig,
        commands: [...BASE_COMMANDS, ...(g.commands ?? [])],
        presets: (g.simulatorPresets ?? []).map((p) => ({ id: p.id, label: p.label })),
        leaderboards: g.leaderboards ?? [],
      })),
    );

    api.get('/api/accounts', async () => (await db.select().from(accounts).orderBy(accounts.createdAt)).map(present));

    api.post('/api/accounts', async (req) => {
      const body = parse(
        z.object({ tiktokUsername: username, displayName: z.string().trim().max(60).optional(), activeGameId: z.string().optional() }),
        req.body,
      );
      const gameId = body.activeGameId ?? DEFAULT_GAME_ID;
      gameOf(gameId);
      const [a] = await db
        .insert(accounts)
        .values({ tiktokUsername: body.tiktokUsername, displayName: body.displayName ?? '', overlayToken: newToken(), activeGameId: gameId })
        .onConflictDoNothing()
        .returning();
      if (!a) throw new HttpError(409, 'Bu kullanıcı adı zaten ekli');
      return present(a);
    });

    api.patch('/api/accounts/:id', async (req) => {
      const { id } = req.params as { id: string };
      const body = parse(z.object({ tiktokUsername: username.optional(), displayName: z.string().trim().max(60).optional() }), req.body);
      const before = await load(id);
      const a = await update(id, body);
      if (body.tiktokUsername && body.tiktokUsername !== before.tiktokUsername) await manager.updateConnection(a);
      return present(a);
    });

    api.delete('/api/accounts/:id', async (req) => {
      const { id } = req.params as { id: string };
      await load(id);
      await manager.deactivate(id);
      await db.delete(accounts).where(eq(accounts.id, id));
      hub.kickOverlays(id);
      return { ok: true };
    });

    api.post('/api/accounts/:id/activate', async (req) => {
      const { id } = req.params as { id: string };
      await manager.activate(await load(id));
      return present(await update(id, { isActive: true }));
    });

    api.post('/api/accounts/:id/deactivate', async (req) => {
      const { id } = req.params as { id: string };
      await load(id);
      await manager.deactivate(id);
      return present(await update(id, { isActive: false }));
    });

    api.post('/api/accounts/:id/connect', async (req) => {
      const { id } = req.params as { id: string };
      const a = await update(id, { tiktokEnabled: true });
      await manager.updateConnection(a);
      return present(a);
    });

    api.post('/api/accounts/:id/disconnect', async (req) => {
      const { id } = req.params as { id: string };
      const a = await update(id, { tiktokEnabled: false });
      await manager.updateConnection(a);
      return present(a);
    });

    api.post('/api/accounts/:id/rotate-token', async (req) => {
      const { id } = req.params as { id: string };
      const a = await update(id, { overlayToken: newToken() });
      hub.kickOverlays(id);
      return present(a);
    });

    api.put('/api/accounts/:id/game', async (req) => {
      const { id } = req.params as { id: string };
      const { gameId } = parse(z.object({ gameId: z.string() }), req.body);
      gameOf(gameId);
      const a = await update(id, { activeGameId: gameId });
      const rt = manager.get(id);
      if (rt) await rt.switchGame(gameId);
      else hub.toOverlay(id, 'game:changed', { gameId });
      return present(a);
    });

    api.put('/api/accounts/:id/rotation', async (req) => {
      const { id } = req.params as { id: string };
      const rotation = parse(
        z.object({
          enabled: z.boolean(),
          items: z
            .array(z.object({ gameId: z.string(), minutes: z.number().int().min(3).max(240) }))
            .min(1)
            .max(10),
        }),
        req.body,
      );
      rotation.items.forEach((it) => gameOf(it.gameId));
      const a = await update(id, { rotation });
      manager.get(id)?.setRotation(rotation);
      return present(a);
    });

    api.get('/api/accounts/:id/config', async (req) => {
      const { id } = req.params as { id: string };
      const a = await load(id);
      const def = gameOf((req.query as { gameId?: string }).gameId ?? a.activeGameId);
      const [row] = await db
        .select({ config: accountGameConfigs.config })
        .from(accountGameConfigs)
        .where(and(eq(accountGameConfigs.accountId, id), eq(accountGameConfigs.gameId, def.id)))
        .limit(1);
      const resolved = resolveConfig(def, row?.config);
      return {
        gameId: def.id,
        defaults: def.defaultConfig,
        override: row?.config ?? null,
        effective: resolved.config,
        error: resolved.ok ? null : resolved.error,
      };
    });

    api.put('/api/accounts/:id/config', async (req) => {
      const { id } = req.params as { id: string };
      const a = await load(id);
      const body = parse(z.object({ config: z.record(z.string(), z.unknown()), gameId: z.string().optional() }), req.body);
      const def = gameOf(body.gameId ?? a.activeGameId);
      const resolved = resolveConfig(def, body.config);
      if (!resolved.ok) throw new HttpError(400, `Geçersiz ayar: ${resolved.error}`);
      await db
        .insert(accountGameConfigs)
        .values({ accountId: id, gameId: def.id, config: body.config })
        .onConflictDoUpdate({
          target: [accountGameConfigs.accountId, accountGameConfigs.gameId],
          set: { config: body.config, updatedAt: new Date() },
        });
      const rt = manager.get(id);
      if (rt && rt.gameId === def.id) await rt.reloadConfig();
      return { effective: resolved.config };
    });

    api.delete('/api/accounts/:id/config', async (req) => {
      const { id } = req.params as { id: string };
      const a = await load(id);
      const def = gameOf((req.query as { gameId?: string }).gameId ?? a.activeGameId);
      await db.delete(accountGameConfigs).where(and(eq(accountGameConfigs.accountId, id), eq(accountGameConfigs.gameId, def.id)));
      const rt = manager.get(id);
      if (rt && rt.gameId === def.id) await rt.reloadConfig();
      return { effective: def.defaultConfig };
    });

    api.post('/api/accounts/:id/command', async (req) => {
      const { id } = req.params as { id: string };
      const body = parse(z.object({ cmd: z.string().min(1).max(40), payload: z.unknown().optional() }), req.body);
      manager.require(id).host.command(body.cmd, body.payload);
      return { ok: true };
    });

    api.post('/api/accounts/:id/sim', async (req) => {
      const { id } = req.params as { id: string };
      const rt = manager.require(id);
      const body = parse(z.object({ input: simInput.optional(), presetId: z.string().optional() }), req.body);
      if (body.input) manager.simulator.send(id, body.input as SimInput);
      if (body.presetId) {
        const preset = rt.host.definition?.simulatorPresets?.find((p) => p.id === body.presetId);
        if (!preset) throw new HttpError(404, 'Preset bulunamadı');
        preset.events?.forEach((e, i) => setTimeout(() => manager.simulator.send(id, e), i * 150));
        if (preset.command) {
          const { cmd, payload } = preset.command;
          setTimeout(() => manager.get(id)?.host.command(cmd, payload), (preset.events?.length ?? 0) * 150);
        }
      }
      return { ok: true };
    });

    api.post('/api/accounts/:id/sim/crowd', async (req) => {
      const { id } = req.params as { id: string };
      manager.require(id);
      const body = parse(
        z.object({ on: z.boolean(), users: z.number().int().min(1).max(500).default(100), rate: z.number().min(0.5).max(200).default(15) }),
        req.body,
      );
      if (body.on) manager.simulator.startCrowd(id, body.users, body.rate);
      else manager.simulator.stopCrowd(id);
      return { crowd: manager.simulator.crowdInfo(id) };
    });

    api.get('/api/accounts/:id/events', async (req) => {
      const { id } = req.params as { id: string };
      return manager.get(id)?.events ?? [];
    });

    api.get('/api/accounts/:id/leaderboard', async (req) => {
      const { id } = req.params as { id: string };
      const a = await load(id);
      const q = parse(
        z.object({
          metric: z.string().min(1).max(40),
          scope: z.enum(['daily', 'all_time']).default('daily'),
          limit: z.coerce.number().int().min(1).max(100).default(10),
          gameId: z.string().optional(),
        }),
        req.query,
      );
      return readLeaderboard(db, id, q.gameId ?? a.activeGameId, q.metric, q.scope, q.limit);
    });

    api.get('/api/accounts/:id/matches', async (req) => {
      const { id } = req.params as { id: string };
      const a = await load(id);
      const gameId = (req.query as { gameId?: string }).gameId ?? a.activeGameId;
      return db
        .select()
        .from(matches)
        .where(and(eq(matches.accountId, id), eq(matches.gameId, gameId)))
        .orderBy(desc(matches.endedAt))
        .limit(20);
    });
  });
}
