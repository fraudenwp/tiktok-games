import type { SeededRng } from '@canli/core';

/** Commentator lines. Placeholders: {isim} {sayi} {kalkis} {varis} {puan}. */
export const LINES = {
  throw: {
    small: ['{isim} bir simit fırlattı!', '{isim} simidi havaya attı, martılar uyandı!', 'Simit havada! Atan: {isim}'],
    medium: ['{isim} {sayi} simit attı, kanatlar çırpınıyor!', '{isim} poşeti açtı: {sayi} simit!', 'Martılar dikkat, {isim} {sayi} simit saldı!'],
    large: ['SİMİT YAĞMURU! {isim} {sayi} simit yağdırdı!', '{isim} simitçiyi kiraladı, {sayi} simit havada!', 'Gökyüzü simit doldu! Teşekkürler {isim}!'],
    huge: ['{isim} fırını boşalttı: {sayi} simit!', 'Bu ne cömertlik! {isim} {sayi} simit attı!', '{isim} sayesinde martılar bayram ediyor!'],
    tray: ['SİMİT TEPSİSİ! {isim} koca tepsiyi havaya fırlattı!', '{isim} tepsiyi devirdi! İçinde altın simitler var!', 'Boğaz\'ın en cömerdi {isim}! Tepsi havada!'],
  },
  golden: ['{isim} ALTIN SİMİDİ kaptı! +{puan}', 'Altın simit {isim}\'in gagasında! +{puan}', '{isim} parladı: altın simit! +{puan}'],
  lead: ['{isim} öne geçti!', 'Sürünün başı artık {isim}!', '{isim} liderliği kaptı!'],
  flock: ['Sürü büyüyor: {sayi} martı vapurun peşinde!', '{sayi} martı oldu, simitçi terledi!', 'Gökyüzü kalabalık: {sayi} martı!'],
  start: [
    'Vapur {kalkis} iskelesinden kalktı! Yorum yaz, martı ol!',
    'Düdük çaldı, {varis} yolundayız! Simitler hazır!',
    'Yeni sefer başladı! Hediye at, simit yağsın!',
  ],
  end: ['Vapur {varis}\'e yanaştı! Simit kralı: {isim} ({puan})', '{varis} iskelesi! Bu seferin kralı {isim}, {puan} simit!', 'Halat atıldı! {isim} {puan} simitle kazandı!'],
  endEmpty: ['Vapur {varis}\'e yanaştı ama kimse simit kapamadı!', 'Martılar bu sefer aç kaldı. Bir dahaki vapura!'],
  share: ['{isim} paylaştı, simitçi {sayi} simit daha attı!', 'Paylaşım bereketi: {isim} için {sayi} simit!'],
} as const;

export function line(rng: SeededRng, list: readonly string[], vars: Record<string, string | number>): string {
  return rng.pick(list).replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key] ?? ''));
}
