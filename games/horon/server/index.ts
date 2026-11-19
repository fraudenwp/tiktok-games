import { defineGame, type SimInput } from '@canli/core';
import { configSchema, defaultConfig, type HoronConfig } from './config';
import { createHoron, type HoronState, type HoronView } from './engine';

const NAMES = ['Temel', 'Fadime', 'Dursun', 'Cemile', 'İdris', 'Hatice', 'Rıza', 'Zehra', 'Recep', 'Ayşe', 'Cemal', 'Nazmiye'];
const user = (i: number) => ({ userId: `preset-horon-${i}`, uniqueId: `horoncu_${i}`, nickname: `${NAMES[i % NAMES.length]} ${Math.floor(i / NAMES.length) + 1}` });
/** The same comment from several preset viewers (crowd commands need many people). */
const many = (n: number, comment: string): SimInput[] => Array.from({ length: n }, (_, i) => ({ type: 'chat', user: user(i), comment }));

export default defineGame<HoronConfig, HoronState, HoronView>({
  id: 'horon',
  name: 'Yayla Horonu',
  description: "Kemençe eşliğinde Karadeniz horonu: yorumlarla horonu hızlandır, diz çöktür, titret; anketlere katıl; Son Horon'da en son ayakta kalan usta olur.",
  version: 1,
  configSchema,
  defaultConfig,
  createGame: createHoron,
  commands: [
    { id: 'finale', label: "Son Horon'u başlat" },
    { id: 'poll', label: 'Anket başlat' },
    { id: 'faster', label: 'Hızlandır (test)' },
  ],
  leaderboards: [
    { metric: 'horon_coin', label: 'En cömertler (coin)' },
    { metric: 'usta', label: 'Horon ustaları (Son Horon galibiyeti)' },
    { metric: 'horonbasi', label: 'Horonbaşı olma sayısı' },
  ],
  simulatorPresets: [
    { id: 'crowd', label: '12 kişi horona', events: many(12, 'selam') },
    { id: 'speed', label: '6 kişi "sıkıştır"', events: many(6, 'sıkıştır') },
    { id: 'kneel', label: '6 kişi "çök"', events: many(6, 'çök') },
    { id: 'shimmy', label: '6 kişi "titre"', events: many(6, 'titre') },
    { id: 'hop', label: '"hoppa" yaz', events: [{ type: 'chat', comment: 'hoppa' }] },
    { id: 'forward', label: '"öne" yaz', events: [{ type: 'chat', user: user(9), comment: 'öne' }] },
    { id: 'poll', label: 'Anket başlat', command: { cmd: 'poll' } },
    { id: 'answers', label: '5 kişi "1" yazsın', events: many(5, '1') },
    { id: 'hamsi', label: 'Gül (1)', events: [{ type: 'gift', coins: 1, giftName: 'Gül' }] },
    { id: 'kemence', label: 'Parmak Kalp (5)', events: [{ type: 'gift', coins: 5, giftName: 'Parmak Kalp' }] },
    { id: 'tulum', label: 'El Kalp (100)', events: [{ type: 'gift', coins: 100, giftName: 'El Kalp' }] },
    { id: 'yayla', label: 'Para Tabancası (500)', events: [{ type: 'gift', coins: 500, giftName: 'Para Tabancası' }] },
    { id: 'efsane', label: 'Galaksi (1000)', events: [{ type: 'gift', coins: 1000, giftName: 'Galaksi' }] },
    { id: 'likes', label: 'Beğeni yağmuru', events: [{ type: 'like', count: 120 }] },
    { id: 'finale', label: 'Son Horon', command: { cmd: 'finale' } },
  ],
});
