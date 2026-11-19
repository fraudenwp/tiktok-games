import type { SeededRng } from '@canli/core';

/** Commentator lines. Placeholders: {isim} {sayi} {secenek} {yuzde}. */
export const LINES = {
  gift: {
    hamsi: ['{isim} hamsi yağdırdı! 🐟', 'Hamsiler uçuyor! Atan: {isim}', '{isim} kasayı boşalttı, hamsi bereketi!'],
    kemence: ['{isim} kemençeyi coşturdu! 🎻', 'Kemençeci {isim} için hızlandı!', 'Teller yanıyor! Teşekkürler {isim}!'],
    tulum: ['TULUM GELDİ! {isim} sayesinde herkes titriyor!', '{isim} tulumcuyu çağırdı, horon şahlandı!', 'Tulum öttü, {isim} yine yaptı yapacağını!'],
    yayla: ['YAYLA ŞENLİĞİ! {isim} gökyüzünü yaktı! 🎆', '{isim} şenliği başlattı: DELİ HORON!', 'Bütün yayla ayakta! Sağ ol {isim}!'],
    efsane: ['HORON EFSANESİ {isim}! Karadeniz ayağa kalktı! 👑', '{isim} efsane oldu: fişek, hamsi, deli horon!', 'Bu horon {isim}\'in! Herkes titresin!'],
  },
  head: ['Horonbaşı artık {isim}! 🧣', '{isim} başa geçti, mendili salla!', 'Horonu {isim} çekiyor, uşaklar arkasına!'],
  crowd: ['Horon uzuyor: {sayi} uşak kol kola!', '{sayi} kişi horonda, yayla titriyor!', 'Halka büyüdü: {sayi} kişi!'],
  tempo: [
    'Horon ağırlaştı, nefes alın!',
    'Horon kızıştı! "sıkıştır" yazın daha da hızlansın!',
    'SIKIŞTIR! Ayaklar yere değmiyor!',
    'DELİ HORON! Kemençe alev aldı! 🔥',
  ],
  kneel: ['Diz çök! Hep birlikte yere!', 'Çöktük! Şimdi kalk ve titre!', 'Bütün halka diz çöktü, yayla sallandı!'],
  shimmy: ['HEP BİRLİKTE TİTRE! 〰', 'Omuzlar titriyor, Karadeniz coştu!', 'Tiri tiri tiri! Herkes titriyor!'],
  forward: ['{isim} öne geçti!', '{isim} sırayı yarıp öne kaydı!'],
  poll: ['ANKET: {secenek}', 'Soru geldi: {secenek} Yaz bakalım!'],
  pollEnd: ['{secenek} kazandı! (%{yuzde})', 'Karar verildi: {secenek}! (%{yuzde})'],
  finale: [
    'SON HORON! Yorum yazmayan yorulur, en son kalan USTA olur!',
    'Son horon başladı! Yaz yaz yaz, yere düşme!',
    'Dayanma zamanı! Yorum yazan ayakta kalır!',
  ],
  tired: ['{isim} yoruldu, oturdu! 😮‍💨', '{isim} pes etti, çay molası!', '{isim} dizlerine söz geçiremedi!'],
  end: ['HORON USTASI: {isim}! 🏆', 'En son {isim} ayakta kaldı, usta o!', 'Ayakta kalan son kişi {isim}! Alkışlar!'],
  endEmpty: ['Horon bitti! Bir sonrakine bekleriz uşaklar!', 'Kemençe sustu, yeni horon birazdan!'],
  start: ['Kemençe çalıyor! Yorum yaz, horona katıl!', 'Yeni horon kuruldu! "hoppa" yaz, zıpla!', 'Uşaklar halkaya! "sıkıştır" yazın, hızlansın!'],
  follow: ['{isim} takip etti, horona daldı!', 'Hoş geldin {isim}, kol kola gir!'],
  share: ['{isim} horonu paylaştı! 💌', '{isim} bütün yaylayı çağırdı!'],
} as const;

/** Two-choice polls (answer by typing the word or 1 / 2); the winner's key picks the effect. */
export const POLLS = [
  { q: 'Hamsi mi, mısır ekmeği mi?', a: { label: 'Hamsi', key: 'hamsi', words: ['hamsi'] }, b: { label: 'Mısır ekmeği', key: 'misir', words: ['mısır', 'misir', 'ekmek'] } },
  { q: 'Kemençe mi, tulum mu?', a: { label: 'Kemençe', key: 'kemence', words: ['kemençe', 'kemence'] }, b: { label: 'Tulum', key: 'tulum', words: ['tulum'] } },
  { q: 'Çay mı, kahve mi?', a: { label: 'Çay', key: 'cay', words: ['çay', 'cay'] }, b: { label: 'Kahve', key: 'kahve', words: ['kahve'] } },
  { q: 'Yağmur mu, güneş mi?', a: { label: 'Yağmur', key: 'yagmur', words: ['yağmur', 'yagmur'] }, b: { label: 'Güneş', key: 'gunes', words: ['güneş', 'gunes'] } },
  { q: 'Kuymak mı, laz böreği mi?', a: { label: 'Kuymak', key: 'kuymak', words: ['kuymak', 'muhlama'] }, b: { label: 'Laz böreği', key: 'borek', words: ['börek', 'borek', 'laz'] } },
  { q: 'Yayla mı, deniz mi?', a: { label: 'Yayla', key: 'yayla', words: ['yayla'] }, b: { label: 'Deniz', key: 'deniz', words: ['deniz'] } },
] as const;

export function line(rng: SeededRng, list: readonly string[], vars: Record<string, string | number>): string {
  return rng.pick(list).replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key] ?? ''));
}
