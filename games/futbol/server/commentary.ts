import type { SeededRng } from '@canli/core';

/** Commentator lines. Placeholders: {isim} {takim} {rakip} {kaleci} {skor}. */
export const LINES = {
  start: {
    shot: [
      '{isim} topu aldı... vurdu...',
      '{isim} ceza sahası dışından şansını deniyor!',
      '{isim} bir çalım, bir çalım daha... şut!',
      '{isim} sol ayağına aldı, ne yapacak?',
      '{isim} mahallenin Messi\'si gibi sürüyor topu!',
      'Top {isim}\'de, {takim} hücumda!',
    ],
    hardShot: [
      '{isim} füze gibi bir şut çekiyor!',
      '{isim} topa öyle bir vurdu ki ayakkabısı da gitti!',
      '{isim} 30 metreden gönderiyor, top ıslık çalıyor!',
      '{isim} sert vurdu, kalecinin elleri yanacak!',
      'Bomba geliyor! {isim} tüm gücüyle vurdu!',
    ],
    penalty: [
      '{isim} penaltı noktasında, tribünler nefesini tuttu.',
      'Hakem beyaz noktayı gösterdi! Topun başında {isim}.',
      '{isim} topu öptü, beyaz noktaya koydu...',
      'Penaltı! {kaleci} çizgide zıplıyor, {isim} koşuya geçiyor.',
      '{isim} penaltıyı kullanacak, mahalle sessiz!',
    ],
    freeKick: [
      '{isim} frikiğin başında... ağır çekimde izliyoruz!',
      'Baraj kuruldu, {isim} topun başında, rüzgar bile durdu.',
      '{isim} frikik! Roberto Carlos izliyor olmalı...',
      'Tehlikeli bölgede frikik, {isim} nişan alıyor.',
      '{isim} topu falsolu göndermeye hazırlanıyor!',
    ],
    star: [
      'YILDIZ SAHADA! {isim} topu aldı, kimse duramaz!',
      '{isim} sahaya indi, rakipler kenara çekiliyor!',
      'Milyon dolarlık transfer {isim} topla buluştu!',
      '{isim} geliyor! {rakip} defansı dağıldı!',
    ],
    chatShot: [
      '{isim} yorumla geldi: "ŞUT!" Bakalım...',
      '{isim} uzaktan bir deneme yapıyor!',
      'Tribünden {isim} bağırdı, top ona geldi!',
      '{isim} şansını deniyor, hedefe doğru!',
    ],
    header: [
      'Korner! {isim} yükseldi, kafayı vurdu!',
      '{isim} ceza sahasında havalandı!',
      'Orta geldi, {isim} kafayla buluştu!',
      'Yeni takipçi {isim} kafa vuruşunda!',
    ],
    attack: [
      '{takim} taraftarının baskısıyla hücum geliyor!',
      'Tribünler itti, {takim} yükleniyor!',
      'Beğeniler gol olsun! {takim} atakta!',
      '{takim} kalabalık geliyor, ceza sahası karıştı!',
      'Taraftar gücüyle {takim} hücumda!',
    ],
  },
  goal: [
    'GOOOL! {isim} filelere gönderdi! Skor {skor}',
    'GOOOOL! {isim} annesine selam gönderiyor! {skor}',
    'Ve GOL! {isim} bu akşam yemekleri bedava yiyecek! {skor}',
    'GOL GOL GOL! {isim} attı, {takim} coştu! {skor}',
    'Ağları havalandıran {isim}! Skor {skor}',
    'Top ağlarda! {isim} mahallenin kahramanı! {skor}',
    'GOOOL! {kaleci} sadece izledi! {isim} attı! {skor}',
  ],
  goalTeam: [
    'GOOOL! Taraftarın itişiyle {takim} golü buldu! {skor}',
    'Kolektif futbol, kolektif gol! {takim} attı! {skor}',
    'Tribünlerin golü bu! {takim} öne geçiyor! {skor}',
    'Beğeniler ağlara gitti! {takim} golü! {skor}',
  ],
  goalStar: [
    'YILDIZ GOLÜ! {isim} parayı hak etti! {skor}',
    '{isim} yaptı yapacağını! Transfer bedeli çıktı! {skor}',
    'Kimse şaşırmadı: {isim} gol! {skor}',
  ],
  save: [
    '{kaleci} uzandı, kurtardı! Bu adam duvar!',
    '{kaleci} kalesinde örümcek ağı var sanki!',
    'Ne kurtarış! {kaleci} bugün geçit vermiyor!',
    '{kaleci} topu kucakladı, {isim} başını tuttu.',
    '{kaleci} parmak uçlarıyla çeldi! Muhteşem!',
    '{kaleci} uçtu! {isim} inanamıyor!',
  ],
  miss: [
    'Direkten döndü! {isim} kafayı tuttu.',
    'Top auta gitti, komşunun camı tehlikede!',
    '{isim} vurdu ama top üst direği yalayıp çıktı.',
    'Az farkla dışarıda! {isim} bir dahakine.',
    'Top tribünlere gitti, bir taraftar hediye etti kendine!',
    '{isim} çok çok yaklaştı ama olmadı.',
  ],
  transfer: [
    '{isim} transfer oldu → {takim}',
    'Son dakika transferi: {isim} artık {takim} forması giyiyor!',
    '{isim} imzayı attı, {takim} kadrosunda!',
    '{takim} kadrosuna yeni yüz: {isim}!',
  ],
  starArrived: [
    'YILDIZ TRANSFER! {isim} {takim} formasını giydi!',
    'Bomba transfer! {isim} maç sonuna kadar {takim}\'nin yıldızı!',
    '{isim} helikopterle sahaya indi! {takim} güçlendi!',
  ],
  kickoff: [
    'Ve maç başladı! Yorumla takımını seç: 1 ya da 2!',
    'Hakem düdüğü çaldı, mahalle maçı başlıyor!',
    'Santra yapıldı, iyi olan kazansın!',
    'Topu ortaya koyduk, hadi bakalım!',
  ],
  halftime: [
    'İlk yarı sona erdi. Skor {skor}.',
    'Devre arası! Çaylar mahalleden. Skor {skor}.',
    'Hakem ilk yarıyı bitirdi, oyuncular soyunma odasına. {skor}',
  ],
  secondHalf: [
    'İkinci yarı başladı!',
    'Takımlar sahada, ikinci 45 başlıyor!',
    'Devre arası bitti, top yeniden yuvarlanıyor!',
  ],
  goldenGoal: [
    'Beraberlik! ALTIN GOL zamanı, ilk atan kazanır!',
    'Uzatmalar başladı: ilk gol maçı bitirir!',
    'Altın gol! Kalpler dayanacak mı?',
  ],
  fulltimeWin: [
    'Maç bitti! {takim} kazandı, skor {skor}!',
    'Son düdük! {takim} mahallenin kralı! {skor}',
    'Ve bitti! {takim} galip, {rakip} rövanş istiyor! {skor}',
  ],
  fulltimeDraw: [
    'Maç berabere bitti: {skor}. Dostluk kazandı!',
    'Kimse kazanamadı, herkes yoruldu. {skor}',
    'Puanlar paylaşıldı! {skor}',
  ],
  bus: [
    '{takim} deplasman otobüsü yola çıktı! {isim} paylaştı!',
    '{isim} paylaştı, {takim} otobüsü kornaya bastı!',
    'Otobüs geliyor! {isim} {takim} taraftarını taşıyor!',
  ],
} as const;

export function line(rng: SeededRng, list: readonly string[], vars: Record<string, string>): string {
  return rng.pick(list).replace(/\{(\w+)\}/g, (_, key: string) => vars[key] ?? '');
}
