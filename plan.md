# Görev: TikTok LIVE interaktif oyun platformu ("Canlı Oyunlar") + ilk oyun: "Mahalle Maçı" (futbol)

Tek sunucuda (Hetzner + Dokploy, Docker) çalışacak bir platform kur. Çekirdek altyapı ortak olacak; her oyun kodda kendi klasöründe eklenti olarak duracak. Yeni oyun eklemek = yeni bir klasör açıp ortak arayüzü uygulamak ve kayda eklemek olmalı; çekirdeğe dokunmak gerekmemeli.
Birden fazla TikTok hesabı aynı anda yayında olabilmeli; her hesap aynı oyunu ya da farklı oyunları, birbirinden tamamen izole şekilde çalıştırabilmeli.
Ücretli servis KULLANMA: LLM yok, TTS yok, ücretli API yok.

## Teknoloji
- pnpm monorepo, TypeScript her yerde
- `apps/server`: Node.js 20+, Fastify (veya Express) + Socket.IO
- `apps/web`: Vite + React (admin paneli) ve overlay kabuğu (PixiJS v8). Build çıktısını server statik olarak servis etsin, yani production'da tek app container.
- `packages/core`: olay tipleri, Game SDK arayüzleri, ortak yardımcılar
- `games/<oyun-id>/`: her oyunun `server/` (oyun motoru) ve `client/` (renderer) kısmı
- Veritabanı: PostgreSQL + Drizzle ORM

## Ortamlar ve deploy (önemli)
**Lokal geliştirme:**
- `docker-compose.dev.yml`: sadece PostgreSQL (opsiyonel Adminer). Uygulama host'ta `pnpm dev` ile çalışır ve bu DB'ye bağlanır.
- `.env.example` dosyasında lokal varsayılanlar hazır olsun; `cp .env.example .env && docker compose -f docker-compose.dev.yml up -d && pnpm dev` ile her şey ayağa kalksın.

**Production (Dokploy):**
- Veritabanı uygulamayla aynı compose'da DEĞİL. Dokploy'da ayrı bir PostgreSQL servisi olarak oluşturulacak; uygulama ona sadece `DATABASE_URL` ENV'i ile bağlanır.
- Repo kökünde tek bir multi-stage `Dockerfile` olsun (sadece app). Prod için postgres içeren bir compose dosyası yazma.
- `DATABASE_SSL` (true/false) ENV'i desteklensin.
- Migration'lar: Drizzle ile üretilmiş SQL migration dosyaları repoda dursun. Uygulama açılırken bunları otomatik çalıştırsın; aynı anda iki instance migration'a girmesin diye Postgres advisory lock kullan. Ayrıca elle çalıştırmak için `pnpm db:migrate` komutu olsun.
- `/healthz` (process ayakta) ve `/readyz` (DB bağlantısı hazır) endpoint'leri olsun. Dokploy healthcheck'i `/readyz`'i kullanacak.
- Graceful shutdown: SIGTERM gelince TikTok bağlantılarını kapat, devam eden maç durumlarını kaydet, sonra çık.
- Tüm ENV'ler README'de tablo halinde: `DATABASE_URL`, `DATABASE_SSL`, `PORT`, `PUBLIC_BASE_URL`, `SESSION_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` (ilk admin), `MAX_ACTIVE_ACCOUNTS`, `EULER_API_KEY` (opsiyonel, varsayılan boş), `LOG_LEVEL`, `DEBUG_RAW_EVENTS`.

## Çekirdek kavramlar
- **Admin kullanıcı:** paneli kullanan kişi (e-posta + şifre, bcrypt, httpOnly cookie oturumu). İlk admin ENV'den oluşturulur. Admin tüm hesapları yönetir.
- **Hesap (TikTok yayıncı hesabı):** panelden eklenen TikTok kullanıcı adı kaydı. İstenildiği kadar hesap eklenebilir.
  - Her hesabın aynı anda **bir aktif oyunu** vardır. Aynı oyun birden fazla hesapta aynı anda çalışabilir; farklı hesaplar farklı oyunlar da oynatabilir.
  - Her hesabın sabit, tahmin edilemez bir overlay token'ı vardır: `/o/:token`. Bu URL her zaman o hesabın o an aktif oyununu gösterir. Hesapta oyun değiştirilince OBS'teki URL'yi değiştirmek gerekmez; overlay yeni oyunun renderer'ını otomatik yükler.
  - Oyun değiştirme TikTok bağlantısını koparmaz: eski oyun örneği `dispose` edilir, yenisi aynı olay akışına bağlanır.
  - Token panelden yenilenebilir (eski URL geçersiz olur).
- **İzolasyon:** oyun durumu, oyun ayarları, lider tabloları ve maç geçmişi `(hesapId, oyunId)` bazında tutulur. Hesap A'daki futbol maçı hesap B'deki futbol maçını hiçbir şekilde etkilemez (ayrı state, ayrı RNG, ayrı zamanlayıcı, ayrı Socket.IO odası: `account:<id>`).
- **Oyun ayarları:** her oyunun kodda `defaultConfig`'i var; her hesap bunun üstüne kendi override'ını kaydeder (DB'de `account_game_configs`). Etkin ayar = varsayılan + hesap override'ı.
- **Bağlantı Yöneticisi:** her aktif hesap için tek TikTok bağlantısı. Aynı anda aktif hesap sayısı `MAX_ACTIVE_ACCOUNTS` ile sınırlı. Bağlanma denemeleri sıraya alınsın (aynı anda topluca bağlanma yok).
- **Olay Otobüsü:** Bağlantı → normalize olay → o hesabın aktif oyun örneği. Gerçek bağlantı ve simülatör aynı formatta olay üretir; oyunlar kaynağı bilmez.

### Veritabanı tabloları (asgari)
`admin_users`, `accounts` (tiktok_username, display_name, overlay_token, active_game_id, is_active, created_at), `account_game_configs` (account_id, game_id, config jsonb), `game_state_snapshots` (account_id, game_id, state jsonb, updated_at — sunucu yeniden başlarsa devam edebilmek için periyodik kayıt), `matches` (account_id, game_id, started_at, ended_at, result jsonb), `leaderboard_entries` (account_id, game_id, scope: 'daily'|'all_time', user_unique_id, nickname, metric, value). Gerekirse genişlet.

## TikTok bağlantısı (dikkatli yaz)
- Kütüphane: `tiktok-live-connector` (^2.5). `new TikTokLiveConnection(username, { enableExtendedGiftInfo: true })`, `connection.on(WebcastEvent.GIFT | CHAT | LIKE | MEMBER | FOLLOW | SHARE, ...)`.
- Resmi olmayan bir kütüphane; imzalama Euler Stream üzerinden, API key olmadan ücretsiz topluluk limitleriyle çalışıyor. Limitler sunucu başına olduğu için bağlanma denemelerini sıraya al, limit hatasını yakalayıp ilgili hesabın kartında göster. `EULER_API_KEY` doluysa kullan, boşsa ücretsiz modda çalış.
- Normalize olay formatı (`packages/core`): `{ type: 'chat'|'gift'|'like'|'follow'|'share'|'join', userId, uniqueId, nickname, avatarUrl, coins, giftName, repeatCount, comment, likeCount, msgId, ts }`.
- Alan adlarını tahmin etme; `node_modules/tiktok-live-connector` ve `tiktok-live-proto` tiplerinden doğrula. `DEBUG_RAW_EVENTS=true` iken her hesap için ilk 50 ham olayı `logs/raw-<username>.jsonl` dosyasına yaz. Beklenenler: `data.user.uniqueId`, `data.user.nickname`, `data.user.avatarThumb?.urlList?.[0]`; hediye değeri için sırayla `giftDetails?.diamondCount`, `gift?.diamondCount`, `extendedGiftInfo?.diamond_count`.
- Hediye serisi kuralı: `giftType === 1 && !repeatEnd` ise ara olaydır. Oyuna işleme, sadece `gift_streak_progress` olarak yayınla (oyunlar isterse "kombo x{n}" gösterir). Seri bitince ya da seri yapılamayan bir hediye gelince `coins = diamondCount * repeatCount` olarak bir kez `gift` olayı üret.
- `msgId` ile tekrar eleme; kopmada üstel bekleme ile yeniden bağlanma. Hesap başına durum: bağlı / yeniden bağlanıyor / yayında değil / imza limiti / hata. "Yayında değil" durumunda belirli aralıklarla tekrar dene (hesap aktif kaldığı sürece), böylece yayıncı yayını açınca otomatik bağlansın.

## Game SDK (packages/core) — platformun kalbi
Oyunlar KODDAN eklenir: çalışma zamanında oyun yükleme/upload yok. `games/registry.ts` içinde açık bir liste olsun (yeni oyun = klasör + bu listeye bir satır). Admin paneli sadece kayıtlı oyunlar arasından seçim ve ayar yapar.

Her oyun şu sözleşmeyi uygular:

~~~ts
interface GameDefinition<Config, State> {
  id: string;                          // "futbol"
  name: string;                        // "Mahalle Maçı"
  description: string;
  version: number;                     // state/config şeması değişince artır
  configSchema: ZodSchema<Config>;     // admin panelinde form otomatik üretilsin
  defaultConfig: Config;
  createGame(ctx: GameContext<Config>, restoredState?: State): GameInstance<State>;
  simulatorPresets?: SimulatorPreset[];  // oyuna özel hazır test butonları
}

interface GameInstance<State> {
  onEvent(e: LiveEvent): void;         // normalize olay
  tick(dtMs: number): void;            // sunucu döngüsü (10–20 Hz)
  getSnapshot(): State;                // overlay'e giden tam durum
  onAdminCommand(cmd: string, payload?: unknown): void; // başlat/duraklat/sıfırla + oyuna özel komutlar
  onConfigChange(config: unknown): void;  // canlı ayar güncellemesi
  dispose(): void;
}

interface GameContext<Config> {
  accountId: string;
  config: Config;
  rng: SeededRng;                       // test için seed verilebilir
  emit(fx: string, payload: unknown): void;  // tek seferlik efekt/animasyon olayı (sadece bu hesabın overlay'ine)
  ticker(text: string): void;           // spiker bandına yazı
  sound(id: string): void;              // ortak ses yöneticisi
  store: {                              // kalıcı veri, otomatik olarak (accountId, gameId) ile kapsamlı
    addLeaderboard(metric: string, user: LiveUser, value: number): Promise<void>;
    getLeaderboard(metric: string, scope: 'daily' | 'all_time', limit: number): Promise<Entry[]>;
    saveMatchResult(result: unknown): Promise<void>;
  };
  log: Logger;
}
~~~

- Oyun motoru sunucuda çalışır (otoriter). Overlay sadece snapshot + efekt olaylarını çizer. Sunucu periyodik snapshot (delta olabilir) ve anlık `fx` olayları yayınlar, sadece ilgili hesabın odasına.
- Oyunlar `ctx.store` dışında DB'ye doğrudan erişmez; kapsam karışmasın.
- Client tarafı: `games/<id>/client` bir `GameRenderer` export eder: `mount(pixiApp, shell)`, `onSnapshot(state)`, `onFx(fx, payload)`, `unmount()`. Overlay kabuğu, hesabın aktif oyununa göre doğru renderer'ı dinamik import eder; oyun değişince eskisini unmount edip yenisini mount eder.
- `games/_template/` adında, yeni oyun için kopyalanacak minimal çalışır bir şablon oyun bırak (ör. "hediye sayacı": her hediye bir sütunu yükseltir). Bu şablon SDK sınırlarının doğru kurulduğunu da kanıtlasın.

## Ortak bileşenler (tüm oyunlar kullanır)
- Avatar proxy + cache (`/avatar?u=...`, CORS sorunu olmasın, LRU bellek + disk cache, sadece TikTok CDN alan adlarına izin ver). Yüklenemezse renkli daire içinde baş harfler.
- Overlay kabuğu: 1080x1920 dikey, şeffaf arka plan opsiyonu, TikTok güvenli alanı (sağ ~140 px ve alt ~%25'e kritik bilgi konmaz), spiker ticker bandı, "kombo x{n}" göstergesi, ses yöneticisi (`public/sfx/` içindeki yerel dosyalar; dosya yoksa sessizce atlar), sunucu bağlantısı kopunca otomatik yeniden bağlanma.
- Lider tablosu bileşeni ve maç geçmişi.
- Takım/katılım yardımcıları (yorumla takım seçme, otomatik dengeleme) ve rol hesaplama yardımcıları (en çok coin atan = rol X). Birçok oyun bunları kullanacak; futbola gömme.

## Admin paneli
- Giriş.
- **Hesaplar ekranı:** tüm hesaplar kart olarak; her kartta TikTok kullanıcı adı, bağlantı durumu, aktif oyun, canlı mini skor/özet, izleyici sayısı. Hesap ekle/düzenle/sil, aktif/pasif yap.
- **Hesap detay ekranı:**
  - Bağlan/kes, bağlantı durumu, son 50 olay logu
  - Aktif oyunu seç/değiştir (kayıtlı oyunlar listesinden)
  - Overlay URL'sini kopyala, token'ı yenile, OBS kurulum ipucu
  - Oyun ayarları: `configSchema`'dan otomatik üretilen form; bu hesaba özel kaydedilir ve canlı uygulanır; "varsayılana dön" butonu
  - Oyun komutları: başlat / duraklat / sıfırla + oyunun tanımladığı ek komutlar
  - Lider tablosu ve son maçlar
- **Genel simülatör (her hesapta, her oyunda çalışır):** sahte yorum (metin + kullanıcı), istenen coin değeriyle sahte hediye (repeatCount ile seri dahil), toplu beğeni, takip, paylaşım. "Kalabalık modu": 30–200 sahte kullanıcı rastgele hızda olay üretir. Simülatör olayları gerçek olaylarla aynı yoldan geçer ve sadece seçili hesaba gider. Simülatör, TikTok bağlantısı olmayan bir hesapta da çalışır.
- Oyunun `simulatorPresets` butonları (ör. futbolda "kırmızıya penaltı").

## İLK OYUN: games/futbol — "Mahalle Maçı"
Tüm sayılar `configSchema` / `defaultConfig` ile ayarlanabilir olsun.

**Takımlar:** Kırmızı vs Mavi (isim/renk ayarlanabilir). Yorumda "1"/"kırmızı" → kırmızı, "2"/"mavi" → mavi. Maç boyunca takım değişmez. Takımsız biri hediye atarsa kişi sayısı az olan takıma atanır ve ticker'da "{isim} transfer oldu → Mavi" yazar.

**Roller (canlı güncellenir):**
- Kaptan = takımda en çok coin atan (avatarında kaptanlık bandı)
- Kaleci = takımda en çok coin atan ikinci kişi; rakibin gol ihtimalini -10 puan düşürür; kurtarışta avatarı görünür
- Taraftar = yorum yazan herkes; avatarı kendi takımının tribününe oturur (kapasite dolunca en eskisi çıkar)

**Hediye → aksiyon (coin değerine göre):**

| Coin | Aksiyon | Gol ihtimali |
|---|---|---|
| 1–9 | Şut | %15 |
| 10–98 | Sert şut | %35 |
| 99–298 | Penaltı | %75 |
| 299–998 | Frikik (ağır çekim) | %90 |
| 999+ | Yıldız transfer: gol garanti, gönderen maç sonuna kadar büyük avatarla "Yıldız" | %100 |

- Seri hediyelerde coin toplamı en fazla 5 aksiyona dönüşür, artanı takımın baskı barına gider. Aksiyon kuyruğu en fazla 8; fazlası bara.
- Aksiyonlar sırayla oynar (~2–3 sn). Rakip kaleci bonusu uygulanır.

**Beğeni:** Kendi takımının baskı barını doldurur (takımsızsa iki takıma yarı yarıya). Bar dolunca (300 beğeni) otomatik atak (%20 gol), bar sıfırlanır.
**Takip:** Tribünde bayrak sallanır. **Paylaşım:** "Deplasman otobüsü", takımın barına küçük bonus.
**Tezahürat:** Yorumda "gol/hadi/vur" geçerse tribünde dalga (takım başına 3 sn'de en fazla 1).

**Maç akışı:** 2 devre × 3 dk, devre arası 30 sn. Beraberlikte 60 sn altın gol; yine beraberse berabere. Maç sonu ekranı 15 sn: skor, kazanan, maçın adamı (en çok gol), en büyük destekçi, kaptanlar. Sonra yeni maç otomatik başlar. Günün lig tablosu (takım galibiyetleri + gol krallığı) ve tüm zamanlar gol krallığı `ctx.store` ile, hesap bazında.

**Spiker:** Her olay tipi için 5–10 adet esprili Türkçe şablon cümle, rastgele seçilsin. Örnek: "{isim} topu aldı... vurdu... GOOOL!", "{kaleci} uzandı, kurtardı! Bu adam duvar!", "{isim} penaltı noktasında, tribünler nefesini tuttu."

**Ekran:** Üstte skorbord (isimler, skor, dakika, devre); ortada üstten saha (basit vektör oyuncular ve top); kenarlarda tribünler; şut/gol/kurtarışta atan kişinin avatarı ve ismi büyük. Kaptan/kaleci/yıldız rozetleri takım taraflarında. Güvenli alan kurallarına uy.

**Simülatör presetleri:** "Kırmızıya penaltı", "Maviye yıldız transfer", "Beğeni yağmuru", "Altın gole git".

## Testler
- `packages/core`: normalizer (streak, tekrar eleme, eksik alanlar), hesap izolasyonu (iki hesaba gelen olaylar birbirine karışmıyor), oyun değiştirmede eski örneğin dispose edilmesi.
- `games/futbol`: vitest ile coin → aksiyon eşlemesi, kaleci bonusu, takım ataması/dengeleme, kuyruk limiti, roller, altın gol; seed'li RNG ile tekrarlanabilir tam maç simülasyonu.
- `games/_template`: en az bir uçtan uca test (simülatör olayı → snapshot).
- Migration'ların boş bir DB'ye sıfırdan uygulanabildiğini doğrulayan bir test/CI adımı.

## Teslim
- Türkçe README: mimari özet, lokal geliştirme adımları, ENV tablosu, Dokploy deploy adımları (önce Dokploy'da PostgreSQL servisi oluştur → `DATABASE_URL`'yi app servisine ENV olarak gir → Dockerfile ile deploy et → `/readyz` healthcheck), OBS ve TikTok LIVE Studio'ya Browser Source ekleme (1080x1920), ses dosyalarının yeri.
- `docs/yeni-oyun-ekleme.md`: `_template`'ten yeni oyun çıkarma rehberi (klasörü kopyala → id/isim değiştir → `games/registry.ts`'e ekle → test yaz).
- Kabul kriterleri:
  1. TikTok'a hiç bağlanmadan, sadece simülatörle futbol maçı baştan sona oynanabiliyor.
  2. Aynı sunucuda 3 hesap aynı anda çalışıyor: ikisi futbol, biri _template. Hesaplar birbirinin skorunu, ayarını, lider tablosunu etkilemiyor.
  3. Bir hesapta oyun futboldan _template'e değiştirildiğinde OBS'teki overlay URL'si aynı kalıyor ve yeni oyun otomatik yükleniyor; TikTok bağlantısı kopmuyor.
  4. Sunucu yeniden başlatılınca aktif hesaplar tekrar bağlanıyor ve devam eden maç son kaydedilen durumdan sürüyor.
  5. Kalabalık modunda 200 kullanıcıyla overlay 60 fps'e yakın akıcı.
  6. Lokal: `docker compose -f docker-compose.dev.yml up -d && pnpm dev` ile çalışıyor. Prod: sadece Dockerfile + dışarıdaki bir Postgres'e işaret eden `DATABASE_URL` ile çalışıyor, migration'lar açılışta otomatik uygulanıyor.

Önce mimari planı, klasör yapısını ve DB şemasını çıkar, onayımı al; sonra sırasıyla core → server (hesaplar, bağlantı yöneticisi, DB) → admin/overlay kabuğu → _template → futbol olarak uygula. Her aşamada çalışır durumda bırak.