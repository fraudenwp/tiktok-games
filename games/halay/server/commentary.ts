import type { SeededRng } from '@canli/core';

/** Commentator lines. Placeholders: {isim} {sayi}. */
export const LINES = {
  gift: {
    taki: ['{isim} geline çeyrek altın taktı! 🪙', '{isim} damada altın iğneledi!', 'Takı töreni: {isim} bir çeyrek taktı!'],
    para: ['{isim} oyuncuların başından PARA SAÇTI! 💸', 'Paralar havada! Saçan: {isim}', '{isim} cebini boşalttı, halay coştu!'],
    bilezik: ['{isim} geline BİLEZİK taktı! 💛', 'Altın bilezik {isim}\'den! Alkışlar!', '{isim} kuyumcuyu kapattı, bilezik takıldı!'],
    fisek: ['{isim} HAVAİ FİŞEK attırdı! Davulcu coştu! 🎆', 'Gökyüzü renk renk! Teşekkürler {isim}!', '{isim} fişekleri patlattı, halay hızlandı!'],
    sahne: ['DÜĞÜN SAHİBİ {isim}! Bütün mahalle ayakta! 👑', '{isim} düğünü şenlendirdi: altın yağmuru, fişek, davul zurna!', 'Bu düğün {isim}\'in! Herkes halaya!'],
  },
  head: ['Mendil {isim}\'de! Yeni halaybaşı! 🧣', '{isim} halaybaşına geçti, mendili salla!', 'Halayı artık {isim} çekiyor!'],
  crowd: ['Halay uzuyor: {sayi} kişi el ele!', '{sayi} kişi halayda, davulcu terledi!', 'Pist doldu: {sayi} kişi oynuyor!'],
  fever: ['COŞKU! Davul zurna hızlandı! 🔥', 'Oyun havası! Herkes zıplasın!', 'Mahalle sallanıyor, halay coştu!'],
  follow: ['{isim} takip etti, halaya mendil salladı!', 'Hoş geldin {isim}, gel halaya!'],
  share: ['{isim} düğün davetiyesini paylaştı! 💌', '{isim} herkesi düğüne çağırdı!'],
  start: ['Davul zurna çalıyor! Yorum yaz, halaya katıl! 💃', 'Mahalle düğünü başladı! Hediye at, geline takı tak!', 'Davulcu hazır, zurnacı hazır, halay başlıyor!'],
  end: ['Düğün bitti! Günün halaybaşı {isim}! 👑', 'Bir düğünün daha sonu, mendil {isim}\'de kaldı!', 'Davul sustu! Halaybaşı {isim}, alkışlar!'],
  endEmpty: ['Düğün bitti ama halay kurulmadı. Bir sonrakine bekleriz!', 'Davulcu yalnız çaldı bu sefer, yorum yazan halaya katılır!'],
} as const;

export function line(rng: SeededRng, list: readonly string[], vars: Record<string, string | number>): string {
  return rng.pick(list).replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key] ?? ''));
}
