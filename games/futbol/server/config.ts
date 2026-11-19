import { z } from 'zod';

export const TEAMS = ['red', 'blue'] as const;
export type TeamId = (typeof TEAMS)[number];

const team = z.object({
  name: z.string().min(1).max(20).describe('Takım adı'),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).describe('Renk'),
  keywords: z.array(z.string().min(1)).min(1).describe('Takım seçme kelimeleri (virgülle)'),
});

const tier = (label: string) =>
  z
    .object({
      minCoins: z.number().int().min(1).describe('En az coin'),
      chance: z.number().min(0).max(100).describe('Gol ihtimali (%)'),
    })
    .describe(label);

export const configSchema = z.object({
  teams: z.object({ red: team.describe('Takım 1'), blue: team.describe('Takım 2') }).describe('Takımlar'),
  match: z
    .object({
      halfSeconds: z.number().int().min(10).max(1800).describe('Devre süresi (sn)'),
      halftimeSeconds: z.number().int().min(0).max(600).describe('Devre arası (sn)'),
      goldenGoalSeconds: z.number().int().min(0).max(600).describe('Altın gol süresi (sn, 0 = kapalı)'),
      endScreenSeconds: z.number().int().min(3).max(120).describe('Maç sonu ekranı (sn)'),
      playersPerTeam: z.number().int().min(5).max(11).describe('Takım başına sahadaki oyuncu'),
    })
    .describe('Maç akışı'),
  actions: z
    .object({
      shot: tier('Şut'),
      hardShot: tier('Sert şut'),
      penalty: tier('Penaltı'),
      freeKick: tier('Frikik (ağır çekim)'),
      star: tier('Yıldız transfer (gol garanti)'),
      keeperBonus: z.number().min(0).max(100).describe('Rakip kaleci varsa gol ihtimalinden düşülen puan'),
      maxPerStreak: z.number().int().min(1).max(50).describe('Bir hediye serisinden en fazla aksiyon'),
      queueLimit: z.number().int().min(1).max(50).describe('Aksiyon kuyruğu sınırı'),
      durationMs: z.number().int().min(800).max(10000).describe('Aksiyon süresi (ms)'),
      freeKickDurationMs: z.number().int().min(800).max(15000).describe('Frikik süresi (ms)'),
      chatShot: z
        .object({
          words: z.array(z.string().min(1)).describe('Şut kelimeleri'),
          chance: z.number().min(0).max(100).describe('Gol ihtimali (%)'),
          cooldownSeconds: z.number().min(5).max(600).describe('Kişi başı bekleme (sn)'),
        })
        .describe('Yorum şutu (coin atmadan)'),
      header: z.object({ chance: z.number().min(0).max(100).describe('Gol ihtimali (%)') }).describe('Kafa vuruşu (takip edince, maç başı 1)'),
    })
    .describe('Hediye aksiyonları'),
  pressure: z
    .object({
      likesToFill: z.number().int().min(10).describe('Barı dolduran beğeni'),
      autoAttackChance: z.number().min(0).max(100).describe('Otomatik atak gol ihtimali (%)'),
      coinValue: z.number().min(0).describe('Artan 1 coin = kaç beğeni'),
      shareBonus: z.number().min(0).describe('Paylaşım bonusu (beğeni)'),
    })
    .describe('Baskı barı'),
  crowd: z
    .object({
      standCapacity: z.number().int().min(1).max(60).describe('Tribün kapasitesi (takım başına)'),
      cheerWords: z.array(z.string().min(1)).describe('Tezahürat kelimeleri'),
      cheerCooldownSeconds: z.number().min(0).max(60).describe('Tezahürat bekleme süresi (sn)'),
    })
    .describe('Tribün'),
});

export type FutbolConfig = z.infer<typeof configSchema>;

export const defaultConfig: FutbolConfig = {
  teams: {
    red: { name: 'Kırmızı', color: '#e53935', keywords: ['1', 'kırmızı', 'kirmizi'] },
    blue: { name: 'Mavi', color: '#1e88e5', keywords: ['2', 'mavi'] },
  },
  match: { halfSeconds: 180, halftimeSeconds: 30, goldenGoalSeconds: 60, endScreenSeconds: 15, playersPerTeam: 11 },
  actions: {
    shot: { minCoins: 1, chance: 15 },
    hardShot: { minCoins: 10, chance: 35 },
    penalty: { minCoins: 99, chance: 75 },
    freeKick: { minCoins: 299, chance: 90 },
    star: { minCoins: 999, chance: 100 },
    keeperBonus: 10,
    maxPerStreak: 5,
    queueLimit: 8,
    durationMs: 2500,
    freeKickDurationMs: 4500,
    chatShot: { words: ['şut', 'sut'], chance: 12, cooldownSeconds: 30 },
    header: { chance: 30 },
  },
  pressure: { likesToFill: 300, autoAttackChance: 20, coinValue: 10, shareBonus: 30 },
  crowd: { standCapacity: 40, cheerWords: ['gol', 'hadi', 'vur'], cheerCooldownSeconds: 3 },
};
