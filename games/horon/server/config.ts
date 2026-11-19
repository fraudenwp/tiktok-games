import { z } from 'zod';

export const GIFT_TIERS = ['hamsi', 'kemence', 'tulum', 'yayla', 'efsane'] as const;
export type GiftTier = (typeof GIFT_TIERS)[number];

const tier = (label: string) =>
  z
    .object({
      gift: z.string().min(1).max(24).describe('Ekranda yazan hediye'),
      minCoins: z.number().int().min(1).describe('En az coin (bu ve daha pahalı her hediye sayılır)'),
    })
    .describe(label);

const words = (label: string) => z.array(z.string().min(1)).describe(label);

export const configSchema = z.object({
  round: z
    .object({
      seconds: z.number().int().min(60).max(3600).describe('Horon süresi (sn)'),
      finaleSeconds: z.number().int().min(20).max(300).describe('Son Horon (dayanma) süresi (sn)'),
      resultSeconds: z.number().int().min(5).max(120).describe('Sonuç ekranı (sn)'),
    })
    .describe('Tur'),
  dancers: z
    .object({
      max: z.number().int().min(4).max(24).describe('Horondaki en fazla kişi'),
      idleKickSeconds: z.number().int().min(30).max(3600).describe('Hareketsiz kişi horondan çıkar (sn)'),
      hopCooldownSeconds: z.number().min(0).max(60).describe('Zıplama bekleme süresi (sn)'),
      forwardCooldownSeconds: z.number().min(5).max(600).describe('"öne" bekleme süresi (sn)'),
    })
    .describe('Horon'),
  words: z
    .object({
      hop: words('Zıplama kelimeleri'),
      shimmy: words('Titreme kelimeleri'),
      speed: words('Hızlandırma kelimeleri (toplu)'),
      kneel: words('Diz çökme kelimeleri (toplu)'),
      forward: words('Öne geçme kelimeleri'),
    })
    .describe('Yorum komutları'),
  crowd: z
    .object({
      voteWindowSeconds: z.number().min(2).max(60).describe('Toplu komut için süre (sn)'),
      voteShare: z.number().min(0.05).max(1).describe('Gereken oran (horondakilerin)'),
      minVotes: z.number().int().min(1).max(50).describe('En az kişi'),
      tempoHoldSeconds: z.number().min(5).max(120).describe('Hız seviyesi kaç sn sürer'),
    })
    .describe('Toplu komutlar'),
  polls: z
    .object({
      everySeconds: z.number().int().min(20).max(1800).describe('Anket aralığı (sn)'),
      durationSeconds: z.number().int().min(5).max(120).describe('Anket süresi (sn)'),
    })
    .describe('Anketler'),
  gifts: z
    .object({
      hamsi: tier('Hamsi yağdırır'),
      kemence: tier('Kemençe coşar (hızlanır)'),
      tulum: tier('Tulum girer, herkes titrer'),
      yayla: tier('Yayla şenliği (havai fişek, DELİ HORON)'),
      efsane: tier('Horon efsanesi (büyük gösteri)'),
    })
    .describe('Hediyeler'),
  hype: z
    .object({
      likesToFill: z.number().int().min(10).describe('Hızlandıran beğeni'),
      coinValue: z.number().min(0).describe('1 coin = kaç beğeni'),
    })
    .describe('Beğeniler'),
  finale: z
    .object({
      drainPerSecond: z.number().min(1).max(50).describe('Saniyede düşen güç'),
      refillPerComment: z.number().min(1).max(100).describe('Yorum başına dolan güç'),
    })
    .describe('Son Horon'),
});

export type HoronConfig = z.infer<typeof configSchema>;

export const defaultConfig: HoronConfig = {
  round: { seconds: 420, finaleSeconds: 75, resultSeconds: 15 },
  dancers: { max: 18, idleKickSeconds: 300, hopCooldownSeconds: 3, forwardCooldownSeconds: 30 },
  words: {
    hop: ['hoppa', 'hop', 'hopa'],
    shimmy: ['titre', 'titret', 'tiri'],
    speed: ['sıkıştır', 'sikistir', 'hızlan', 'hizlan', 'hızlı', 'hizli'],
    kneel: ['çök', 'cok', 'diz'],
    forward: ['öne', 'one', 'ileri'],
  },
  crowd: { voteWindowSeconds: 8, voteShare: 0.25, minVotes: 3, tempoHoldSeconds: 25 },
  polls: { everySeconds: 70, durationSeconds: 20 },
  gifts: {
    // TikTok gift prices: Rose 1, Finger Heart 5, Hand Hearts 100, Money Gun 500, Galaxy 1000 coins
    hamsi: { gift: 'Gül', minCoins: 1 },
    kemence: { gift: 'Parmak Kalp', minCoins: 5 },
    tulum: { gift: 'El Kalp', minCoins: 100 },
    yayla: { gift: 'Para Tabancası', minCoins: 500 },
    efsane: { gift: 'Galaksi', minCoins: 1000 },
  },
  hype: { likesToFill: 200, coinValue: 5 },
  finale: { drainPerSecond: 8, refillPerComment: 28 },
};
