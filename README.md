# Canlı Oyunlar

TikTok LIVE yayınları için interaktif oyun platformu. İzleyiciler yorum, hediye, beğeni, takip ve paylaşımla oyunu canlı yönetir. Overlay OBS / TikTok LIVE Studio'ya tarayıcı kaynağı olarak eklenir.

- Birden fazla TikTok hesabı aynı anda yayında olabilir. Her hesap aynı ya da farklı oyunu tamamen izole çalıştırır.
- Oyunlar kodda eklenti olarak durur. Yeni oyun eklemek için bir klasör açıp `games/registry.ts`'e bir satır eklemek yeterli (bkz. [docs/yeni-oyun-ekleme.md](docs/yeni-oyun-ekleme.md)).
- Ücretli servis yok. LLM, TTS ve ücretli API kullanılmıyor. TikTok bağlantısı `tiktok-live-connector` ile, Euler Stream'in ücretsiz topluluk limitleriyle çalışır.
- İlk oyun: **Mahalle Maçı**, 3D futbol:
  - Sahne Three.js ile çiziliyor.
  - Karakterlere izleyiciler atanıyor ve isimleri başlarının üstünde görünüyor.
  - Tribünlerde taraftar avatarları oturuyor.
  - Arayüz Pixi'de 2D ve sahnenin üstünde duruyor.
- **Simit Kapmaca**, 3D Boğaz vapuru:
  - Yorum yazan herkes martı olur ve isimli martısı vapurun etrafında uçar.
  - Hediye simitçiye simit attırır. Coin arttıkça simit sayısı artar, 999+ coin "simit tepsisi" olur ve içinde altın simit çıkar.
  - Beğeni martıyı hızlandırır, yorumda "kap" yazınca martı atılır.
  - Seferin sonunda en çok simit kapan "Simit Kralı" olur.
- Şablon oyun: **Hediye Sayacı** (`games/_template`), 2D.

## Mimari

```
TikTok LIVE ─► TikTokSource ─┐
                             ├─► EventPipeline (normalize, seri birleştirme, msgId eleme) ─► AccountRuntime (hesap başına)
Simülatör ───────────────────┘                                                             ├─ GameHost → GameInstance (otoriter oyun motoru)
                                                                                           ├─ 20 Hz tick, kendi RNG'si
                                                                                           └─ Socket.IO odası account:<id> → Overlay /o/:token
```

| Klasör | İçerik |
|---|---|
| `packages/core` | Olay tipleri, normalizer (`EventPipeline`), Game SDK (`GameDefinition`, `GameInstance`, `GameContext`, `GameRenderer`), `GameHost`, seed'li RNG, takım/rol yardımcıları, simülatör olay üreticisi, test yardımcıları |
| `apps/server` | Fastify + Socket.IO, Drizzle/PostgreSQL, admin API, oturum, bağlantı yöneticisi, simülatör, avatar proxy |
| `apps/web` | Admin paneli (React) ve overlay kabuğu (PixiJS v8, 1080x1920) |
| `games/<id>/server` | Oyun motoru (sunucuda çalışır) |
| `games/<id>/client` | Oyun renderer'ı (overlay'de çalışır) |
| `games/registry.ts` | Kayıtlı oyunların tek listesi |

Ayrıntılar: [docs/mimari.md](docs/mimari.md).

**İzolasyon.** Her hesabın kendine ait şunları var:
- olay hattı,
- oyun örneği,
- RNG,
- zamanlayıcı,
- Socket.IO odası.

Ayarlar, snapshot'lar, lider tabloları ve maçlar veritabanında `(account_id, game_id)` ile kapsamlanır. Oyunlar DB'ye sadece `ctx.store` üzerinden erişir.

## Lokal geliştirme

Gerekenler: Node 20.12+ (öneri 22), pnpm 10+, Docker.

```bash
pnpm install
cp .env.example .env
docker compose -f docker-compose.dev.yml up -d   # sadece PostgreSQL (localhost:5433)
pnpm dev                                         # server :3100 + Vite :5173
```

- Panel: http://localhost:5173. Giriş bilgileri `.env` dosyasındaki `ADMIN_EMAIL` / `ADMIN_PASSWORD` (varsayılan `admin@example.com` / `admin123`).
- Overlay: panelde hesabın detay sayfasından kopyalanan `http://localhost:5173/o/<token>`.
- Adminer: `docker compose -f docker-compose.dev.yml --profile tools up -d` ile http://localhost:8080 adresinde açılır.
- 5433 portu doluysa `PG_PORT=5544 docker compose ...` ile başlatın ve `.env` içindeki `DATABASE_URL`'yi de buna göre güncelleyin.

**TikTok'a bağlanmadan deneme:**
1. Hesap ekleyin.
2. Detay sayfasında "TikTok bağlantısını kes"e basın.
3. "Aktif et"e basın.
4. Simülatörü (yorum, hediye, beğeni, kalabalık modu, presetler) kullanın.

Komutlar:

| Komut | Ne yapar |
|---|---|
| `pnpm dev` | Server (tsx watch) + Vite |
| `pnpm test` | Tüm birim/e2e testleri (vitest) |
| `pnpm test:db` | Migration'ların boş bir DB'ye sıfırdan uygulandığını doğrular (`TEST_DATABASE_URL`, varsayılan: lokal compose DB) |
| `pnpm typecheck` | Tüm paketlerde TypeScript kontrolü |
| `pnpm build` | Web + server production build'i |
| `pnpm db:generate` | `apps/server/src/db/schema.ts` değişince yeni SQL migration'ı üretir (`apps/server/drizzle/`) |
| `pnpm db:migrate` | Migration'ları elle uygular (uygulama açılışta zaten otomatik uygular) |

## Ortam değişkenleri

| Değişken | Varsayılan | Açıklama |
|---|---|---|
| `DATABASE_URL` | `postgres://canli:canli@localhost:5433/canli` | PostgreSQL bağlantısı |
| `DATABASE_SSL` | `false` | `true` ise SSL ile bağlanır (sertifika doğrulaması yapılmaz, yönetilen DB'ler için) |
| `PORT` | `3100` | HTTP portu |
| `PUBLIC_BASE_URL` | `http://localhost:3100` | Panelde gösterilen overlay URL'lerinin kökü. `https://` ise cookie `Secure` olur |
| `SESSION_SECRET` | dev değeri | Oturum cookie imza anahtarı (en az 16 karakter). Production'da zorunlu |
| `ADMIN_EMAIL` | `admin@example.com` | İlk admin. Yoksa açılışta oluşturulur |
| `ADMIN_PASSWORD` | `admin123` | İlk admin şifresi. Production'da varsayılan değer reddedilir |
| `MAX_ACTIVE_ACCOUNTS` | `10` | Aynı anda aktif hesap sınırı |
| `EULER_API_KEY` | boş | Euler Stream anahtarı. Boşsa ücretsiz modda çalışır |
| `LOG_LEVEL` | `info` | `fatal`, `error`, `warn`, `info`, `debug`, `trace` |
| `DEBUG_RAW_EVENTS` | `false` | `true` ise her hesap için ilk 50 ham TikTok olayı `logs/raw-<kullanıcı>.jsonl` dosyasına yazılır |
| `TZ` | `Europe/Istanbul` (Docker) | Günlük lider tablosunun gün sınırı |

İsteğe bağlı yol ayarları: `MIGRATIONS_DIR`, `WEB_DIST_DIR`, `CACHE_DIR`, `LOG_DIR`.

## Production: Dokploy

Veritabanı uygulamayla aynı compose'da değil, Dokploy'da ayrı bir servis olarak çalışır.

1. **PostgreSQL servisi oluşturun:** Dokploy → Create Service → Database → PostgreSQL. Servisin iç bağlantı adresini (Internal Connection URL) kopyalayın.
2. **Uygulama servisi oluşturun:** Create Service → Application. Kaynak olarak bu repoyu seçin, Build Type olarak **Dockerfile** (repo kökündeki `Dockerfile`).
3. **Environment** sekmesine en az şunları girin:
   ```
   DATABASE_URL=postgres://...   (1. adımdaki adres)
   DATABASE_SSL=false            (dışarıdaki yönetilen bir DB ise true)
   PUBLIC_BASE_URL=https://oyun.alanadiniz.com
   SESSION_SECRET=<uzun rastgele değer>
   ADMIN_EMAIL=...
   ADMIN_PASSWORD=<güçlü şifre>
   ```
4. **Domains:** alan adını container portu **3100**'e yönlendirin (HTTPS açık).
5. **Health check:** yol `/readyz`, port 3100. İmajda ayrıca `HEALTHCHECK` tanımlı.
6. **Deploy.** Açılışta migration'lar otomatik uygulanır. Advisory lock sayesinde aynı anda iki instance migration'a girmez. İlk admin ENV'den oluşturulur.
7. İsteğe bağlı: avatar önbelleği ve ham olay logları için `/app/apps/server/cache` ve `/app/apps/server/logs` dizinlerine volume bağlayın.

| Endpoint | Anlamı |
|---|---|
| `/healthz` | Process ayakta |
| `/readyz` | Migration'lar uygulandı ve DB bağlantısı hazır |

**Graceful shutdown.** SIGTERM gelince sırasıyla:
1. Kalabalık simülasyonları durur.
2. TikTok bağlantıları kapanır.
3. Tüm devam eden oyunların durumu kaydedilir.
4. Process çıkar.

Yeniden başlayınca aktif hesaplar tekrar bağlanır ve maçlar kaldığı yerden devam eder.

## Elle müdahalesiz çalışma

Hesabı bir kez **aktif** et. Sonrası kendiliğinden yürür:

- **Yayın açılınca:** en geç ~30 sn içinde bağlanır. Oyun kaldığı yerden devam eder; yayın 10 dakikadan uzun kapalı kaldıysa yeni maç/sefer başlar.
- **Yayın bitince:** oyun kendiliğinden duraklar; boş maçlar oynanmaz, kayıt şişmez. Panelde "⏸ Yayın bekleniyor" görünür.
- **Maç ve seferler:** biri bitince yenisi kendiliğinden başlar. Günlük lider tablosu gece yarısı kendiliğinden sıfırlanır.
- **Bağlantı sorunları:** kopma, imza limiti ya da sessizce donmuş bağlantı (2,5 dk hiç veri gelmezse) olursa beklenip yeniden bağlanılır.
- **Sunucu yeniden başlarsa:** örneğin deploy ya da çökme sonrası, aktif hesaplar geri gelir, oyunlar son kaydedilen durumdan sürer. Beklenmeyen bir hata process'i düşürürse önce oyunlar kaydedilir; Dokploy container'ı yeniden başlatır.
- **Admin kararları:** panelden elle duraklatırsan sistem bunu ezmez. Otomatik mod sadece yayın açılıp kapandığında devreye girer.
- **Simülatörle deneme:** TikTok açık ama yayın kapalıyken simülatör kullanırsan oyun 30 dakika boyunca çalışır.
- **Otomatik oyun sırası:** varsayılan olarak açık; 20 dk Mahalle Maçı, ardından 15 dk Simit Kapmaca, sonra baştan.
  - Süre dolunca oyun maç ya da sefer arasında değişir (en fazla 5 dk daha bekler). Overlay URL'si aynı kalır, TikTok bağlantısı kopmaz.
  - Yayın kapalıyken sıra ilerlemez.
  - Sıra, süreler ve açma/kapama panelde hesabın detay sayfasındaki "Otomatik oyun sırası" bölümünden değiştirilir.
  - Elle oyun değiştirirsen sıra o oyundan devam eder.
- **Tur süreleri:** maç 2 × 3 dk (+30 sn devre arası, beraberlikte 1 dk altın gol), sefer 2 dk. Hepsi hesabın "Oyun ayarları" bölümünden değiştirilebilir.

## OBS ve TikTok LIVE Studio'ya ekleme

1. Panelde hesabın detay sayfasında **Overlay URL**'sini kopyalayın.
2. OBS ya da TikTok LIVE Studio'da: Kaynak ekle → **Tarayıcı (Browser Source)**.
3. URL'yi yapıştırın, **Genişlik 1080**, **Yükseklik 1920** girin.
4. URL'ye eklenebilecek isteğe bağlı parametreler:

| Parametre | Etkisi |
|---|---|
| `?transparent=1` | Şeffaf arka plan |
| `?muted=1` | Sessiz |
| `?volume=0.5` | Ses seviyesi |

- Hesapta oyun değiştirildiğinde URL'yi değiştirmeye gerek yok. Overlay yeni oyunu otomatik yükler ve TikTok bağlantısı kopmaz.
- "Token yenile" eski URL'yi geçersiz kılar.
- Overlay, TikTok'un güvenli alanına uyar: sağdaki ~140 px'e ve alttaki %25'e kritik bilgi konmaz.

## Sesler

Ses dosyaları `apps/web/public/sfx/<kimlik>.mp3` konumuna konur. Dosya yoksa o ses sessizce atlanır. Kullanılan kimliklerin listesi [apps/web/public/sfx/README.txt](apps/web/public/sfx/README.txt) dosyasında.

## TikTok bağlantısı hakkında

`tiktok-live-connector` resmi olmayan bir kütüphanedir. İmzalama Euler Stream üzerinden yapılır ve ücretsiz limitler sunucu başınadır. Bu yüzden:
- Bağlanma denemeleri tek sıra hâlinde, aralarında birkaç saniye bırakılarak yapılır.
- Limit hatası hesabın kartında "İmza limiti" olarak görünür ve beklenip tekrar denenir.
- Yayında olmayan bir hesap dakikada bir tekrar denenir. Yayıncı yayını açınca otomatik bağlanır.
- Kopmalarda üstel bekleme ile yeniden bağlanılır.
- Alan adları kütüphanenin 2.5 sürümünün tiplerinden doğrulandı: kullanıcı adı `user.displayId`, hediye değeri `gift.diamondCount`. Gerçek veriyi görmek için `DEBUG_RAW_EVENTS=true` kullanın.

## Kabul kriterlerini deneme

1. **Sadece simülatörle tam maç:** hesabı ekleyin, TikTok bağlantısını kesin, aktif edin. Simülatörde "Kalabalık modu"nu başlatın ya da presetleri kullanın.
2. **Üç hesap aynı anda:** üç hesap ekleyin (ikisi futbol, biri Hediye Sayacı) ve aktif edin. Her biri ayrı skor, ayar ve lider tablosu tutar.
3. **Oyun değiştirme:** detay sayfasında oyunu değiştirin. Açık overlay aynı URL'de yeni oyuna geçer.
4. **Yeniden başlatma:** server'ı durdurup başlatın. Aktif hesaplar geri gelir, maç son kaydedilen durumdan sürer (snapshot 5 sn'de bir ve kapanışta kaydedilir).
5. **Performans:** 200 kullanıcılı kalabalık modunda overlay 60 fps.
