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
    { id: 'taki', label: 'Çeyrek altın (1)', events: [{ type: 'gift', coins: 1, giftName: 'Gül' }] },
    { id: 'para', label: 'Para saç (10)', events: [{ type: 'gift', coins: 10, giftName: 'Para' }] },
    { id: 'bilezik', label: 'Bilezik (99)', events: [{ type: 'gift', coins: 99, giftName: 'Bilezik' }] },
    { id: 'fisek', label: 'Havai fişek (299)', events: [{ type: 'gift', coins: 299, giftName: 'Fişek' }] },
    { id: 'sahne', label: 'Düğün sahibi (999)', events: [{ type: 'gift', coins: 999, giftName: 'Aslan' }] },
    { id: 'likes', label: 'Beğeni yağmuru', events: [{ type: 'like', count: 120 }] },
    { id: 'hop', label: '"oley" yaz', events: [{ type: 'chat', comment: 'oley' }] },
  ],
});
