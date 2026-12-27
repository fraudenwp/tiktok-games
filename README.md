# Canlı Oyunlar (Live Games)

Interactive games for TikTok LIVE. Viewers play by commenting, sending gifts,
liking, following and sharing. The game is an overlay that you add to OBS or
TikTok LIVE Studio as a browser source.

- Several TikTok accounts can be live at the same time. Each one runs its own
  game, fully separate from the others.
- Games are plugins. A new game is a folder and one line in `games/registry.ts`
  (see [docs/yeni-oyun-ekleme.md](docs/yeni-oyun-ekleme.md), in Turkish).
- No paid services. There is no LLM, TTS or paid API. The TikTok connection uses
  `tiktok-live-connector` within the free community limits of Euler Stream.

The admin panel, the overlay and the comment commands are in Turkish.

## Games

| Game | Id | |
|---|---|---|
| **Mahalle Maçı** | `futbol` | 3D street football. Players on the pitch are viewers, with their names above their heads, and fans sit in the stands |
| **Simit Kapmaca** | `simit` | A Bosphorus ferry. Everyone who comments becomes a seagull with their name on it. Gifts make the simit seller throw simits, likes speed the gull up, and writing "kap" makes it dive. The best catcher is the "Simit King" |
| **Mahalle Düğünü** | `halay` | A street wedding with a halay line. Comment to join the dance, send gifts to pin gold on the bride. The biggest giver leads the line |
| **Yayla Horonu** | `horon` | A Black Sea horon to the kemençe. Viewers vote in the comments to speed it up, kneel or shimmy, and answer polls. In the final round the last one standing wins |
| **Hediye Sayacı** | `_template` | A small 2D gift counter, meant as a starting point for new games |

The 3D scenes use Three.js. The text and score panels on top are drawn with PixiJS.

## Architecture

```
TikTok LIVE ─► TikTokSource ─┐
                             ├─► EventPipeline (normalise, merge gift streaks, drop duplicates) ─► AccountRuntime (one per account)
Simulator ───────────────────┘                                                                     ├─ GameHost → GameInstance (the game runs on the server)
                                                                                                   ├─ 20 ticks per second, own random generator
                                                                                                   └─ Socket.IO room account:<id> → overlay /o/:token
```

| Folder | |
|---|---|
| `packages/core` | Event types, `EventPipeline`, the game SDK (`GameDefinition`, `GameInstance`, `GameContext`, `GameRenderer`), `GameHost`, seeded random generator, team and role helpers, simulator events, test helpers |
| `apps/server` | Fastify and Socket.IO, Drizzle with PostgreSQL, admin API, sessions, connection manager, simulator, avatar proxy |
| `apps/web` | Admin panel (React) and the overlay (PixiJS v8, 1080x1920) |
| `games/<id>/server` | Game engine, runs on the server |
| `games/<id>/client` | Game renderer, runs in the overlay |
| `games/registry.ts` | The list of games |

More detail, in Turkish: [docs/mimari.md](docs/mimari.md).

Each account has its own event pipeline, game instance, random generator, timer
and Socket.IO room. Settings, snapshots, leaderboards and matches are stored per
account and game, and a game can reach the database only through `ctx.store`.

## Local development

You need Node 20.12 or newer (22 recommended), pnpm 10 or newer, and Docker.

```bash
pnpm install
cp .env.example .env
docker compose -f docker-compose.dev.yml up -d   # PostgreSQL only, on localhost:5433
pnpm dev                                         # server on :3100, Vite on :5173
```

- Panel: http://localhost:5173. Sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD`
  from `.env` (`admin@example.com` / `admin123` by default).
- Overlay: `http://localhost:5173/o/<token>`, copied from the account page in the panel.
- Adminer: `docker compose -f docker-compose.dev.yml --profile tools up -d`, then http://localhost:8080.
- If port 5433 is taken, start with `PG_PORT=5544 docker compose ...` and change
  `DATABASE_URL` in `.env` to match.

To try it without TikTok:

1. Add an account.
2. On its page, press "TikTok bağlantısını kes" (disconnect from TikTok).
3. Press "Aktif et" (activate).
4. Use the simulator: comments, gifts, likes, crowd mode and presets.

| Command | |
|---|---|
| `pnpm dev` | Server (tsx watch) and Vite |
| `pnpm test` | All unit and end-to-end tests (vitest) |
| `pnpm test:db` | Checks that the migrations apply to an empty database (`TEST_DATABASE_URL`, the local compose database by default) |
| `pnpm typecheck` | TypeScript check of all packages |
| `pnpm build` | Production build of web and server |
| `pnpm db:generate` | New SQL migration after a change in `apps/server/src/db/schema.ts` |
| `pnpm db:migrate` | Applies migrations by hand. The app also does this on start |

## Environment variables

| Variable | Default | |
|---|---|---|
| `DATABASE_URL` | `postgres://canli:canli@localhost:5433/canli` | PostgreSQL connection |
| `DATABASE_SSL` | `false` | `true` connects over SSL without checking the certificate, for managed databases |
| `PORT` | `3100` | HTTP port |
| `PUBLIC_BASE_URL` | `http://localhost:3100` | Base of the overlay URLs shown in the panel. With `https://` the cookie is `Secure` |
| `SESSION_SECRET` | dev value | Signs the session cookie, at least 16 characters. Required in production |
| `ADMIN_EMAIL` | `admin@example.com` | First admin, created on start if missing |
| `ADMIN_PASSWORD` | `admin123` | Password of the first admin. The default is refused in production |
| `MAX_ACTIVE_ACCOUNTS` | `10` | How many accounts can be active at once |
| `EULER_API_KEY` | empty | Euler Stream key. Free mode when empty |
| `LOG_LEVEL` | `info` | `fatal`, `error`, `warn`, `info`, `debug`, `trace` |
| `DEBUG_RAW_EVENTS` | `false` | `true` writes the first 50 raw TikTok events of each account to `logs/raw-<user>.jsonl` |
| `TZ` | `Europe/Istanbul` (Docker) | Decides when the daily leaderboard starts over |

Optional paths: `MIGRATIONS_DIR`, `WEB_DIST_DIR`, `CACHE_DIR`, `LOG_DIR`.

## Production with Dokploy

The database runs as its own Dokploy service, not in the same compose file.

1. **Database:** Create Service → Database → PostgreSQL. Copy its Internal Connection URL.
2. **App:** Create Service → Application, with this repository as the source and
   **Dockerfile** as the build type.
3. **Environment:** set at least these:
   ```
   DATABASE_URL=postgres://...   (from step 1)
   DATABASE_SSL=false            (true for an external managed database)
   PUBLIC_BASE_URL=https://games.example.com
   SESSION_SECRET=<long random value>
   ADMIN_EMAIL=...
   ADMIN_PASSWORD=<strong password>
   ```
4. **Domain:** point it to container port **3100** with HTTPS on.
5. **Health check:** path `/readyz`, port 3100. The image also has a `HEALTHCHECK`.
6. **Deploy.** Migrations run on start, behind a lock so that two instances never
   run them together. The first admin is created from the environment.
7. Optional: mount volumes on `/app/apps/server/cache` (avatars) and
   `/app/apps/server/logs` (raw events).

| Endpoint | |
|---|---|
| `/healthz` | The process is up |
| `/readyz` | Migrations are applied and the database answers |

On SIGTERM the server stops the simulations, closes the TikTok connections,
saves every running game and exits. After a restart the active accounts connect
again and their games continue.

## Running unattended

Activate an account once. After that:

- **The stream starts:** it connects within about 30 seconds. The game continues
  where it stopped, or starts fresh if the stream was off for more than 10 minutes.
- **The stream ends:** the game pauses. The panel shows "⏸ Yayın bekleniyor"
  (waiting for the stream).
- **A round ends:** the next one starts by itself. The daily leaderboard resets at midnight.
- **The connection drops**, hits a limit or goes silent for 2.5 minutes: it waits
  and connects again.
- **The server restarts:** active accounts come back and games continue from the
  last save. After an unexpected error the games are saved before the process exits.
- **You pause a game by hand:** it stays paused. The automatic mode acts only when
  a stream starts or ends.
- **You use the simulator while the stream is off:** the game runs for 30 minutes.

**Game rotation** is on by default: 20 minutes each of Mahalle Düğünü, Yayla
Horonu and Mahalle Maçı, then 15 minutes of Simit Kapmaca, and again from the
top. The switch waits for the end of a round, for 5 minutes at most. The overlay
URL stays the same and the TikTok connection stays open. Order and times are on
the account page under "Otomatik oyun sırası". If you switch games by hand, the
rotation goes on from that game.

**Round length** by default. All of it can be changed under "Oyun ayarları":

| Game | |
|---|---|
| Mahalle Maçı | 2 × 3 minutes, 30 seconds of half-time, 1 minute of golden goal after a draw |
| Simit Kapmaca | 2 minutes |
| Mahalle Düğünü | 10 minutes |
| Yayla Horonu | 7 minutes, plus a 75-second final |

## Adding it to OBS or TikTok LIVE Studio

1. Copy the **Overlay URL** from the account page.
2. Add a **Browser Source**.
3. Paste the URL and set the width to **1080** and the height to **1920**.

| Parameter | |
|---|---|
| `?transparent=1` | Transparent background |
| `?muted=1` | No sound |
| `?volume=0.5` | Volume |

The URL stays the same when you change games. "Token yenile" (renew token) makes
the old URL stop working. The overlay keeps important things out of the areas
TikTok covers: about 140 px on the right and the bottom 25%.

## Sound and music credits

Sound files go to `apps/web/public/sfx/<id>.mp3`. A missing file is simply
skipped. The ids are listed in [apps/web/public/sfx/README.txt](apps/web/public/sfx/README.txt).

| Game | Music |
|---|---|
| Mahalle Düğünü | ["Turkish music on wedding 140906_01.wav"](https://freesound.org/people/klankbeeld/sounds/246334/) by klankbeeld, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). If you stream with it, credit it in your profile or stream description |
| Yayla Horonu | ["Erkek Kadın Oyun Havası"](https://archive.org/details/RizeliSadik-ErkekKadinOyunHavasi) by Rizeli Sadık, public domain |

## About the TikTok connection

`tiktok-live-connector` is not an official library. Requests are signed by Euler
Stream, and the free limits count per server. Because of that:

- Accounts connect one after another, with a few seconds in between.
- When the limit is hit, the account shows "İmza limiti" and tries again later.
- An account that is not live is checked once a minute.
- After a drop, the wait before each new attempt gets longer.
- To see what TikTok really sends, set `DEBUG_RAW_EVENTS=true`.
