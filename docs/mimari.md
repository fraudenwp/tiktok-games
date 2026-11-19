# Canlı Oyunlar — Mimari Plan (onay taslağı)

## 1. Genel akış

```
TikTok LIVE ──► TikTokSource ──┐
                               ├─► Pipeline (normalize → seri birleştirme → msgId eleme) ──► AccountRuntime(hesap)
Simülatör (admin) ─────────────┘                                                             │
                                                                                             ├─ GameInstance (aktif oyun, otoriter)
                                                                                             ├─ tick timer (15 Hz, hesaba özel)
                                                                                             ├─ SeededRng (hesaba özel)
                                                                                             └─ Socket.IO oda: account:<id>
                                                                                                   │ snapshot (10 Hz), fx, ticker, sound, streak
                                                                                                   ▼
                                                                                  Overlay /o/:token (Pixi kabuğu + oyun renderer'ı)
```

- **"Olay otobüsü"** = her hesabın `AccountRuntime.dispatch(event)` metodu. Kaynaklar (TikTok, simülatör) sadece bunu çağırır. Global EventEmitter yok; izolasyon yapısal olarak garanti (hesaplar arasında paylaşılan nesne yok).
- Ham TikTok olayı → `RawLike` ara formata çevrilir (tek TikTok'a bağımlı yer: `apps/server/src/live/tiktok-adapter.ts`). Simülatör de aynı `RawLike` formatında üretir ve **aynı pipeline'dan** geçer (seri/kombo davranışı birebir aynı).
- Oyun değiştirme: `runtime.switchGame(id)` → eski instance `dispose()`, yenisi `createGame()`; overlay'e `game:changed` gider, kabuk eski renderer'ı unmount edip yenisini dinamik import eder. TikTok bağlantısı runtime'ın dışında durduğu için kopmaz.

## 2. Klasör yapısı

```
tiktok/
├─ package.json                 # pnpm scripts: dev, build, test, db:generate, db:migrate
├─ pnpm-workspace.yaml          # apps/*, packages/*, games/*
├─ tsconfig.base.json
├─ vitest.workspace.ts
├─ Dockerfile                   # multi-stage, sadece app
├─ docker-compose.dev.yml       # sadece postgres + adminer
├─ .env.example
├─ README.md
├─ docs/
│  ├─ mimari.md                 # bu dosya
│  └─ yeni-oyun-ekleme.md
├─ packages/core/src/
│  ├─ events.ts                 # LiveEvent, LiveUser, RawLike, StreakProgress
│  ├─ pipeline.ts               # seri birleştirme + msgId eleme (saf, test edilebilir)
│  ├─ sdk.ts                    # GameDefinition, GameInstance, GameContext, GameRenderer, SimulatorPreset
│  ├─ protocol.ts               # Socket.IO mesaj tipleri (server ↔ overlay/admin)
│  ├─ rng.ts                    # seed'li RNG (mulberry32)
│  └─ helpers/
│     ├─ teams.ts               # yorumdan takım seçme, otomatik dengeleme
│     └─ roles.ts               # "en çok coin atan N. kişi" rol hesaplama
├─ apps/server/src/
│  ├─ index.ts                  # boot: env → migrate (advisory lock) → fastify → runtime'ları geri yükle
│  ├─ env.ts                    # zod ile ENV doğrulama
│  ├─ db/{schema.ts,client.ts,migrate.ts}
│  ├─ drizzle/                  # drizzle-kit ile üretilen SQL migration'lar (repoda)
│  ├─ auth.ts                   # bcrypt + imzalı httpOnly cookie
│  ├─ routes/{auth,accounts,games,sim,health,avatar,overlay}.ts
│  ├─ live/
│  │  ├─ tiktok-adapter.ts      # ham olay → RawLike (alan adları lib tiplerinden doğrulanacak)
│  │  ├─ tiktok-source.ts       # tek hesap bağlantısı, durum, üstel backoff, offline yeniden deneme
│  │  └─ connection-manager.ts  # bağlanma kuyruğu (seri, aralıklı), EULER_API_KEY, raw log
│  ├─ runtime/
│  │  ├─ account-runtime.ts     # bir hesabın oyunu, tick'i, rng'si, odası, son 50 olay
│  │  ├─ runtime-manager.ts     # hesapId → runtime, MAX_ACTIVE_ACCOUNTS
│  │  └─ game-store.ts          # ctx.store implementasyonu, (accountId, gameId) ile kapsamlı
│  ├─ simulator.ts              # tekil olaylar + kalabalık modu (30–200 sahte kullanıcı)
│  └─ shutdown.ts               # SIGTERM: bağlantıları kapat → snapshot kaydet → çık
├─ apps/web/
│  ├─ index.html                # admin girişi
│  ├─ overlay.html              # overlay girişi (/o/:token buna yönlenir)
│  └─ src/
│     ├─ admin/                 # React: Login, Accounts, AccountDetail, ConfigForm (JSON Schema'dan), Simulator
│     └─ overlay/               # Pixi kabuğu: 1080x1920 ölçekleme, güvenli alan, ticker, kombo, ses, avatar dokuları, reconnect
├─ games/
│  ├─ registry.ts               # tek liste: { id, server: () => import(...), client: () => import(...) }
│  ├─ _template/{server,client,test}/   # "hediye sayacı"
│  └─ futbol/{server,client,test}/      # "Mahalle Maçı"
└─ public/sfx/                  # yerel ses dosyaları (yoksa sessiz geçilir)
```

`games/registry.ts` her oyun için tek satır; server ve client tarafı lazy import olduğu için server Pixi'yi, tarayıcı oyun motorunu yüklemez.

## 3. Veritabanı şeması (PostgreSQL + Drizzle)

| Tablo | Kolonlar | Anahtar / index |
|---|---|---|
| `admin_users` | id uuid, email text, password_hash text, created_at | PK id, UNIQUE email |
| `accounts` | id uuid, tiktok_username text, display_name text, overlay_token text, active_game_id text (vars. `futbol`), is_active bool (vars. false), **tiktok_enabled** bool (vars. true), created_at, updated_at | PK id, UNIQUE tiktok_username, UNIQUE overlay_token |
| `account_game_configs` | account_id → accounts (cascade), game_id text, config jsonb, updated_at | PK (account_id, game_id) |
| `game_state_snapshots` | account_id (cascade), game_id, **game_version** int, state jsonb, updated_at | PK (account_id, game_id) |
| `matches` | id bigserial, account_id (cascade), game_id, started_at, ended_at, result jsonb | INDEX (account_id, game_id, ended_at desc) |
| `leaderboard_entries` | id bigserial, account_id (cascade), game_id, scope ('daily'\|'all_time'), **period** text, metric text, user_unique_id, nickname, avatar_url, value bigint, updated_at | UNIQUE (account_id, game_id, scope, period, metric, user_unique_id); INDEX (account_id, game_id, scope, period, metric, value desc) |

Plana göre eklemeler:
- `tiktok_enabled`: "Bağlan/Kes" butonu bunu değiştirir. `false` iken hesap sadece simülatörle çalışır (kabul kriteri 1, sahte kullanıcı adlarıyla Euler limiti yemeden test).
- `game_version`: kaydedilmiş state'in oyun sürümü değiştiyse geri yüklemeden yeni başlar.
- `period`: günlük tablo için gün anahtarı (`2026-11-19`, `TZ` ENV'ine göre, varsayılan `Europe/Istanbul`); all_time için `''`. `addLeaderboard` iki satırı tek upsert'te `value = value + excluded.value` ile günceller.
- Takım galibiyetleri de aynı tabloda tutulur (`metric='team_wins'`, `user_unique_id='team:red'`); ayrı tablo yok.

Migration: açılışta `pg_advisory_lock(<sabit>)` → drizzle migrator → unlock. `pnpm db:migrate` aynı fonksiyonu çağırır.

## 4. Hesap yaşam döngüsü

- `is_active=true` → runtime ayakta (oyun çalışıyor) + `tiktok_enabled` ise ConnectionManager bağlanmaya çalışır. `MAX_ACTIVE_ACCOUNTS` aktif hesap sayısını sınırlar; sınır doluysa aktivasyon reddedilir.
- Pasif hesapta runtime yok, kaynak tüketmez.
- Snapshot: 5 sn'de bir + oyun değişiminde + SIGTERM'de `game_state_snapshots`'a yazılır. Açılışta aktif hesaplar, kendi aktif oyunlarının snapshot'ıyla (`restoredState`) geri yüklenir (kabul kriteri 4).
- Oyun değiştirince yeni oyun sıfırdan başlar; eski oyunun snapshot'ı silinir.
- Bağlantı durumları: `connecting | connected | reconnecting | offline (yayında değil) | rate_limited | error | disabled`. Offline'da 60 sn'de bir tekrar dener; rate_limited'da daha uzun bekler; kuyrukta iki bağlanma arasında ~3 sn boşluk bırakılır. İzleyici sayısı `roomUser` olayından alınır.

## 5. API ve Socket protokolü

REST (admin, cookie korumalı):
- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/me`
- `GET/POST /api/accounts`, `PATCH/DELETE /api/accounts/:id`
- `POST /api/accounts/:id/{activate,deactivate,connect,disconnect,rotate-token}`
- `PUT /api/accounts/:id/game` `{ gameId }`
- `GET/PUT/DELETE /api/accounts/:id/config` (aktif oyunun override'ı; DELETE = varsayılana dön)
- `POST /api/accounts/:id/command` `{ cmd, payload }`
- `POST /api/accounts/:id/sim` (tekil olay / preset), `POST /api/accounts/:id/sim/crowd` `{ on, users, rate }`
- `GET /api/accounts/:id/leaderboard?metric&scope`, `GET /api/accounts/:id/matches`
- `GET /api/games` → id, isim, açıklama, JSON Schema (`z.toJSONSchema`, zod v4), defaultConfig, komutlar, presetler

Herkese açık: `/o/:token` (overlay), `/avatar?u=`, `/healthz`, `/readyz`.

Socket.IO:
- Overlay: `auth: { overlayToken }` → sunucu token'ı çözer, sadece `account:<id>` odasına alır. Gelen mesajlar: `game:changed`, `snapshot`, `fx`, `ticker`, `sound`, `streak`. Token yenilenince açık overlay soketleri düşürülür.
- Admin: `/admin` namespace'i, cookie ile; kart durumları, canlı mini skor, olay logu.

## 6. Teknik kararlar

- **Fastify** + `@fastify/static` + `@fastify/cookie` (imzalı cookie, ayrı session store yok), Socket.IO.
- Şifre hash: `bcryptjs` (bcrypt'in saf JS hali; Alpine'da native derleme gerektirmez).
- **zod v4**: `configSchema` → `z.toJSONSchema` → admin'de küçük kendi form üreticimiz (number/string/boolean/enum/iç içe obje). rjsf gibi ağır bağımlılık yok.
- Snapshot her tick'te değil 10 Hz tam durum olarak gider; delta YAGNI (gerekirse sonra).
- Avatar cache: Map tabanlı LRU (bellek) + `cache/avatars/` (disk). İzinli hostlar `*.tiktokcdn.com`, `*.tiktokcdn-us.com`, `*.tiktokcdn-eu.com`, `*.ibyteimg.com` — ham olay loglarından doğrulanıp gerekirse genişletilecek.
- Overlay performansı: sprite'lar kullanıcı id'sine göre tekrar kullanılır (her snapshot'ta yeniden yaratılmaz), avatar dokuları cache'lenir, tribün kapasitesi sınırlı.
- Dev: Vite (5173) `/api`, `/socket.io`, `/avatar`'ı server'a (3100) proxy'ler; `/o/*` → `overlay.html`. Prod: server, web build'ini statik servis eder, tek container.
- Server prod build: `tsup` ile tek bundle; dev'de `tsx watch`.
- Docker: `node:22-alpine`, `TZ=Europe/Istanbul`, healthcheck `/readyz`.
- `tiktok-live-connector@2.5.x`: olay adları ve alanlar kodlamaya başlarken `node_modules` tiplerinden doğrulanacak; tahminle alan adı yazılmayacak.

## 7. Uygulama sırası (her aşama sonunda `pnpm dev` + `pnpm test` çalışır)

1. **İskelet**: pnpm workspace, tsconfig, vitest, docker-compose.dev, .env.example.
2. **core**: tipler, pipeline (seri/eleme), rng, SDK, takım/rol yardımcıları + testleri.
3. **server**: env, DB şema + migration + advisory lock, auth, hesap CRUD, runtime manager, game store, simülatör, ConnectionManager, health, avatar, shutdown. Testler: izolasyon, oyun değişiminde dispose, migration'ın boş DB'ye uygulanması.
4. **web**: admin paneli + overlay kabuğu.
5. **_template** (hediye sayacı) + uçtan uca test.
6. **futbol** + testler (aksiyon eşlemesi, kaleci bonusu, dengeleme, kuyruk limiti, roller, altın gol, seed'li tam maç).
7. **Teslim**: Dockerfile, README, `docs/yeni-oyun-ekleme.md`, CI (`.github/workflows/ci.yml`: postgres servisiyle test + migration).

## 8. Varsayılan olarak seçtiklerim (itiraz yoksa böyle gidiyorum)

- Yeni hesabın varsayılan oyunu `futbol`.
- Günlük lider tablosu `Europe/Istanbul` gününe göre sıfırlanır.
- Oyun değiştirince yeni oyun sıfırdan başlar (eski oyuna dönünce kaldığı yerden devam etmez).
- Simülatör, hesap aktif değilse önce hesabı aktif etmeyi ister (runtime ancak aktif hesapta var). TikTok'a bağlanmadan test için `tiktok_enabled=false` yeterli.
