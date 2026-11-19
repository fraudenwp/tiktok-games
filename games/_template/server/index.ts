import { z } from 'zod';
import { defineGame, toUser, type LiveUser } from '@canli/core';

/**
 * "Hediye Sayacı": minimal template game. Every gift raises its sender's column.
 * Copy this folder to start a new game (see docs/yeni-oyun-ekleme.md).
 */

const configSchema = z.object({
  title: z.string().min(1).max(40).describe('Başlık'),
  maxColumns: z.number().int().min(1).max(10).describe('Gösterilecek sütun sayısı'),
  goalCoins: z.number().int().min(1).describe('Sütunun tam boy olduğu coin miktarı'),
});

export type TemplateConfig = z.infer<typeof configSchema>;

export interface Column {
  user: LiveUser;
  coins: number;
}

export interface TemplateState {
  columns: Column[];
  totalCoins: number;
  likes: number;
  paused: boolean;
  startedAt: number;
}

export interface TemplateView {
  title: string;
  goalCoins: number;
  columns: Column[];
  totalCoins: number;
  likes: number;
  paused: boolean;
}

const MAX_TRACKED = 50;

const fresh = (): TemplateState => ({ columns: [], totalCoins: 0, likes: 0, paused: false, startedAt: Date.now() });

export default defineGame<TemplateConfig, TemplateState, TemplateView>({
  id: '_template',
  name: 'Hediye Sayacı (şablon)',
  description: 'Her hediye gönderenin sütununu yükseltir. Yeni oyunlar için şablon.',
  version: 1,
  configSchema,
  defaultConfig: { title: 'Hediye Sayacı', maxColumns: 6, goalCoins: 500 },
  leaderboards: [{ metric: 'coins', label: 'En çok coin atanlar' }],
  simulatorPresets: [
    { id: 'big', label: 'Büyük hediye (500)', events: [{ type: 'gift', coins: 500 }] },
    { id: 'streak', label: 'Gül serisi (x10)', events: [{ type: 'gift', coins: 1, repeatCount: 10, giftName: 'Gül' }] },
  ],

  createGame(ctx, restored) {
    let state: TemplateState = restored && Array.isArray(restored.columns) ? restored : fresh();

    return {
      onEvent(e) {
        if (state.paused) return;
        if (e.type === 'like') {
          state.likes += e.likeCount;
          return;
        }
        if (e.type !== 'gift' || e.coins <= 0) return;
        const user = toUser(e);
        let col = state.columns.find((c) => c.user.userId === user.userId);
        if (!col) {
          col = { user, coins: 0 };
          state.columns.push(col);
        }
        col.user = user;
        col.coins += e.coins;
        state.columns.sort((a, b) => b.coins - a.coins);
        state.columns.length = Math.min(state.columns.length, MAX_TRACKED);
        state.totalCoins += e.coins;
        ctx.emit('bump', { userId: user.userId, coins: e.coins });
        ctx.ticker(`${user.nickname} ${e.coins} coin attı!`);
        ctx.sound('coin');
        void ctx.store.addLeaderboard('coins', user, e.coins);
      },
      tick() {},
      getSnapshot: () => ({
        title: ctx.config.title,
        goalCoins: ctx.config.goalCoins,
        columns: state.columns.slice(0, ctx.config.maxColumns),
        totalCoins: state.totalCoins,
        likes: state.likes,
        paused: state.paused,
      }),
      serialize: () => state,
      getSummary: () => `${state.totalCoins} coin · ${state.columns.length} destekçi`,
      onAdminCommand(cmd) {
        if (cmd === 'pause') state.paused = true;
        if (cmd === 'start' || cmd === 'resume') state.paused = false;
        if (cmd === 'reset') {
          if (state.totalCoins > 0) {
            void ctx.store.saveMatchResult({
              startedAt: state.startedAt,
              totalCoins: state.totalCoins,
              top: state.columns.slice(0, 3).map((c) => ({ nickname: c.user.nickname, coins: c.coins })),
            });
          }
          state = fresh();
          ctx.ticker('Sayaç sıfırlandı.');
        }
      },
      onConfigChange() {},
      dispose() {},
    };
  },
});
