import { defineGame } from '@canli/core';
import { configSchema, defaultConfig, type HalayConfig } from './config';
import { createHalay, type HalayState, type HalayView } from './engine';

const NAMES = ['Ayşe', 'Mehmet', 'Fatma', 'Ali', 'Zeynep', 'Mustafa', 'Elif', 'Hasan', 'Emine', 'Hüseyin', 'Merve', 'İbrahim'];
const crowd = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    type: 'chat' as const,
    user: { userId: `preset-dancer-${i}`, uniqueId: `halayci_${i}`, nickname: `${NAMES[i % NAMES.length]} ${Math.floor(i / NAMES.length) + 1}` },
    comment: 'oley',
  }));

export default defineGame<HalayConfig, HalayState, HalayView>({
  id: 'halay',
  name: 'Mahalle Düğünü',
  description: 'Davul zurna eşliğinde halay: yorum yazan halaya katılır, hediye geline takı taktırır, en çok atan halaybaşı olur.',
  version: 1,
  configSchema,
  defaultConfig,
  createGame: createHalay,
  commands: [
    { id: 'end_round', label: 'Düğünü bitir' },
    { id: 'fever', label: 'Coşku (test)' },
  ],
  leaderboards: [
    { metric: 'taki', label: 'En çok takı takanlar (coin)' },
    { metric: 'halaybasi', label: 'Halaybaşı olma sayısı' },
  ],
  simulatorPresets: [
    { id: 'crowd', label: '12 kişi halaya', events: crowd(12) },
    { id: 'taki', label: 'Gül (1)', events: [{ type: 'gift', coins: 1, giftName: 'Gül' }] },
    { id: 'para', label: 'Parmak Kalp (5)', events: [{ type: 'gift', coins: 5, giftName: 'Parmak Kalp' }] },
    { id: 'bilezik', label: 'El Kalp (100)', events: [{ type: 'gift', coins: 100, giftName: 'El Kalp' }] },
    { id: 'fisek', label: 'Para Tabancası (500)', events: [{ type: 'gift', coins: 500, giftName: 'Para Tabancası' }] },
    { id: 'sahne', label: 'Galaksi (1000)', events: [{ type: 'gift', coins: 1000, giftName: 'Galaksi' }] },
    { id: 'likes', label: 'Beğeni yağmuru', events: [{ type: 'like', count: 120 }] },
    { id: 'hop', label: '"oley" yaz', events: [{ type: 'chat', comment: 'oley' }] },
  ],
});
