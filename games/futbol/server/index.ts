import { defineGame } from '@canli/core';
import { configSchema, defaultConfig, type FutbolConfig } from './config';
import { createFutbol, type FutbolState, type FutbolView } from './engine';

const RED_FAN = { userId: 'preset-red', uniqueId: 'kirmizici_kemal', nickname: 'Kırmızıcı Kemal' };
const BLUE_FAN = { userId: 'preset-blue', uniqueId: 'mavici_meltem', nickname: 'Mavici Meltem' };

export default defineGame<FutbolConfig, FutbolState, FutbolView>({
  id: 'futbol',
  name: 'Mahalle Maçı',
  description: 'Kırmızı vs Mavi. Yorumla takım seç, hediyeyle şut çek, beğeniyle baskı kur.',
  version: 1,
  configSchema,
  defaultConfig,
  createGame: createFutbol,
  commands: [
    { id: 'golden_goal', label: 'Altın gole git' },
    { id: 'skip_phase', label: 'Sonraki bölüme geç' },
  ],
  leaderboards: [
    { metric: 'goals', label: 'Gol krallığı' },
    { metric: 'coins', label: 'En büyük destekçiler' },
    { metric: 'team_wins', label: 'Takım galibiyetleri' },
  ],
  simulatorPresets: [
    {
      id: 'red_penalty',
      label: 'Kırmızıya penaltı',
      events: [
        { type: 'chat', user: RED_FAN, comment: '1' },
        { type: 'gift', user: RED_FAN, coins: 99, giftName: 'Penaltı' },
      ],
    },
    {
      id: 'blue_star',
      label: 'Maviye yıldız transfer',
      events: [
        { type: 'chat', user: BLUE_FAN, comment: '2' },
        { type: 'gift', user: BLUE_FAN, coins: 999, giftName: 'Aslan' },
      ],
    },
    {
      id: 'like_rain',
      label: 'Beğeni yağmuru',
      events: [
        { type: 'chat', user: RED_FAN, comment: 'kırmızı hadi' },
        { type: 'chat', user: BLUE_FAN, comment: 'mavi vur' },
        { type: 'like', user: RED_FAN, count: 300 },
        { type: 'like', user: BLUE_FAN, count: 300 },
      ],
    },
    { id: 'golden', label: 'Altın gole git', command: { cmd: 'golden_goal' } },
  ],
});
