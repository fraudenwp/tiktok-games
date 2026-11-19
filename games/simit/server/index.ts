import { defineGame } from '@canli/core';
import { configSchema, defaultConfig, type SimitConfig } from './config';
import { createSimit, type SimitState, type SimitViewState } from './engine';

const flock = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    type: 'chat' as const,
    user: { userId: `preset-gull-${i}`, uniqueId: `marti_${i}`, nickname: `Martı ${i + 1}` },
    comment: 'merhaba',
  }));

export default defineGame<SimitConfig, SimitState, SimitViewState>({
  id: 'simit',
  name: 'Simit Kapmaca',
  description: 'Boğaz vapuru: yorum yazan martı olur, hediye simit attırır, en çok simit kapan kazanır.',
  version: 1,
  configSchema,
  defaultConfig,
  createGame: createSimit,
  commands: [
    { id: 'end_round', label: 'Seferi bitir' },
    { id: 'rain', label: 'Simit yağmuru (test)' },
  ],
  leaderboards: [
    { metric: 'simit', label: 'Simit kralları' },
    { metric: 'comert', label: 'En cömertler (coin)' },
    { metric: 'round_wins', label: 'Sefer galibiyetleri' },
  ],
  simulatorPresets: [
    { id: 'flock', label: '10 martı katılsın', events: flock(10) },
    { id: 'rain', label: 'Simit yağmuru (99)', events: [{ type: 'gift', coins: 99, giftName: 'Simit poşeti' }] },
    { id: 'tray', label: 'Simit tepsisi (999)', events: [{ type: 'gift', coins: 999, giftName: 'Tepsi' }] },
    { id: 'likes', label: 'Beğeni turbo', events: [{ type: 'like', count: 40 }] },
    { id: 'dash', label: '"kap" yaz', events: [{ type: 'chat', comment: 'kap' }] },
  ],
});
