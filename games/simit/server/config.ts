import { z } from 'zod';

const tier = (label: string) =>
  z
    .object({
      minCoins: z.number().int().min(1).describe('En az coin'),
      simits: z.number().int().min(1).max(60).describe('Atılan simit'),
    })
    .describe(label);

export const configSchema = z.object({
  round: z
    .object({
      seconds: z.number().int().min(20).max(1800).describe('Tur süresi (sn)'),
      resultSeconds: z.number().int().min(3).max(120).describe('Sonuç ekranı (sn)'),
    })
    .describe('Tur'),
  gulls: z
    .object({
      max: z.number().int().min(5).max(80).describe('En fazla martı'),
      speed: z.number().min(2).max(30).describe('Martı hızı'),
      boostMultiplier: z.number().min(1).max(4).describe('Hızlanma çarpanı'),
      likeBoostMs: z.number().int().min(0).max(2000).describe('Beğeni başına hızlanma (ms)'),
      maxBoostMs: z.number().int().min(0).max(30000).describe('En uzun hızlanma (ms)'),
      dashWords: z.array(z.string().min(1)).describe('Atılma kelimeleri'),
      dashCooldownSeconds: z.number().min(0).max(60).describe('Atılma bekleme süresi (sn)'),
      idleKickSeconds: z.number().int().min(30).max(3600).describe('Hareketsiz martı ayrılır (sn)'),
    })
    .describe('Martılar'),
  throws: z
    .object({
      small: tier('Küçük hediye'),
      medium: tier('Orta hediye'),
      large: tier('Simit yağmuru'),
      huge: tier('Büyük yağmur'),
      tray: tier('Simit tepsisi'),
      goldenChance: z.number().min(0).max(100).describe('Altın simit ihtimali (%)'),
      trayGolden: z.number().int().min(0).max(20).describe('Tepsideki altın simit'),
      throwerBoostMs: z.number().int().min(0).max(30000).describe('Hediye atanın martısı hızlanır (ms)'),
      shareSimits: z.number().int().min(0).max(20).describe('Paylaşımda atılan simit'),
    })
    .describe('Simit atma'),
  scoring: z.object({ goldenPoints: z.number().int().min(1).max(50).describe('Altın simit puanı') }).describe('Puan'),
  route: z
    .object({
      from: z.string().min(1).max(20).describe('Kalkış iskelesi'),
      to: z.string().min(1).max(20).describe('Varış iskelesi'),
    })
    .describe('Güzergah'),
});

export type SimitConfig = z.infer<typeof configSchema>;
export type ThrowTier = 'small' | 'medium' | 'large' | 'huge' | 'tray';

export const defaultConfig: SimitConfig = {
  round: { seconds: 120, resultSeconds: 12 },
  gulls: {
    max: 40,
    speed: 10,
    boostMultiplier: 1.6,
    likeBoostMs: 120,
    maxBoostMs: 5000,
    dashWords: ['kap', 'hop', 'kaptım'],
    dashCooldownSeconds: 3,
    idleKickSeconds: 300,
  },
  throws: {
    small: { minCoins: 1, simits: 1 },
    medium: { minCoins: 10, simits: 3 },
    large: { minCoins: 99, simits: 8 },
    huge: { minCoins: 299, simits: 15 },
    tray: { minCoins: 999, simits: 30 },
    goldenChance: 5,
    trayGolden: 3,
    throwerBoostMs: 6000,
    shareSimits: 3,
  },
  scoring: { goldenPoints: 5 },
  route: { from: 'Eminönü', to: 'Kadıköy' },
};
