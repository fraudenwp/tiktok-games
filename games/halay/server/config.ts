import { z } from 'zod';

export const GIFT_TIERS = ['taki', 'para', 'bilezik', 'fisek', 'sahne'] as const;
export type GiftTier = (typeof GIFT_TIERS)[number];

const tier = (label: string) =>
  z.object({ minCoins: z.number().int().min(1).describe('En az coin') }).describe(label);

export const configSchema = z.object({
  round: z
    .object({
      seconds: z.number().int().min(60).max(3600).describe('Düğün süresi (sn)'),
      resultSeconds: z.number().int().min(5).max(120).describe('Sonuç ekranı (sn)'),
    })
    .describe('Düğün'),
  dancers: z
    .object({
      max: z.number().int().min(4).max(24).describe('Halaydaki en fazla kişi'),
      idleKickSeconds: z.number().int().min(30).max(3600).describe('Hareketsiz kişi halaydan çıkar (sn)'),
      hopWords: z.array(z.string().min(1)).describe('Zıplatma kelimeleri'),
      hopCooldownSeconds: z.number().min(0).max(60).describe('Zıplama bekleme süresi (sn)'),
    })
    .describe('Halay'),
  gifts: z
    .object({
      taki: tier('Çeyrek altın takar'),
      para: tier('Para saçar'),
      bilezik: tier('Bilezik takar'),
      fisek: tier('Havai fişek + davul coşar'),
      sahne: tier('Düğün sahibi (büyük gösteri)'),
    })
    .describe('Hediyeler'),
  hype: z
    .object({
      likesToFill: z.number().int().min(10).describe('Coşku barını dolduran beğeni'),
      coinValue: z.number().min(0).describe('1 coin = kaç beğeni'),
      feverSeconds: z.number().int().min(3).max(120).describe('Coşku (hızlı halay) süresi (sn)'),
    })
    .describe('Coşku barı'),
});

export type HalayConfig = z.infer<typeof configSchema>;

export const defaultConfig: HalayConfig = {
  round: { seconds: 600, resultSeconds: 15 },
  dancers: { max: 18, idleKickSeconds: 300, hopWords: ['oley', 'hop', 'hey'], hopCooldownSeconds: 3 },
  gifts: {
    taki: { minCoins: 1 },
    para: { minCoins: 10 },
    bilezik: { minCoins: 99 },
    fisek: { minCoins: 299 },
    sahne: { minCoins: 999 },
  },
  hype: { likesToFill: 250, coinValue: 5, feverSeconds: 15 },
};
