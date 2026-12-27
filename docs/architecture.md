# Architecture

## Flow

```
TikTok LIVE ──► TikTokSource ──┐
                               ├─► EventPipeline (normalise → merge gift streaks → drop duplicate msgId) ──► AccountRuntime
Simulator (admin) ─────────────┘                                                                              │
                                                                                                              ├─ GameInstance (the running game)
                                                                                                              ├─ tick timer (20 Hz)
                                                                                                              ├─ seeded random generator
                                                                                                              └─ Socket.IO room account:<id>
                                                                                                                    │ snapshot (10 Hz), fx, ticker, sound, streak
                                                                                                                    ▼
                                                                                                 Overlay /o/:token (PixiJS shell + game renderer)
```

- There is no global event bus. TikTok and the simulator both hand their events to
  the runtime of one account, and runtimes share no objects, so accounts cannot
  affect each other.
- A raw TikTok event is first turned into the small `RawLike` format. The only file
  that knows TikTok's own format is `apps/server/src/live/tiktok-adapter.ts`. The
  simulator produces `RawLike` too and goes through the same pipeline, so gift
  streaks behave the same in both.
- When the game of an account changes, the old instance is disposed and a new one is
  created. The overlay receives `game:changed`, unmounts the old renderer and loads
  the new one. The TikTok connection lives outside the game, so it stays open.

## Folders

```
packages/core/src/
├─ events.ts            event and user types
├─ pipeline.ts          gift streaks and duplicate removal, no I/O
├─ sdk.ts               GameDefinition, GameInstance, GameContext
├─ client.ts            GameRenderer and the overlay shell types
├─ host.ts              GameHost, runs one game
├─ protocol.ts          Socket.IO messages between server, overlay and admin
├─ rng.ts               seeded random generator
├─ sim.ts               simulator events
├─ testing.ts           test helpers
└─ helpers/             team choice and balancing, roles by coins sent

apps/server/src/
├─ index.ts             start: environment → migrations → Fastify → restore runtimes
├─ env.ts               environment variables, checked with zod
├─ auth.ts              bcrypt and a signed httpOnly cookie
├─ io.ts                Socket.IO for the overlay and the admin panel
├─ avatar.ts            avatar proxy with a memory and disk cache
├─ simulator.ts         single events and crowd mode
├─ db/                  schema, client, migrations
├─ routes/api.ts        admin API
├─ live/                TikTok adapter, connection of one account, connection queue
└─ runtime/             account runtime, all runtimes, game store, game rotation

apps/web/src/
├─ admin/               React panel
└─ overlay/             PixiJS shell: scaling, ticker, combo, sound, avatars, reconnect

games/
├─ registry.ts          the list of games
└─ <id>/{server,client,test}/
```

Both sides of a game are imported lazily. The server never loads PixiJS, and the
browser never loads a game engine.

## Database

PostgreSQL with Drizzle. The schema is in `apps/server/src/db/schema.ts`.

| Table | Holds | Keys and indexes |
|---|---|---|
| `admin_users` | Panel users | unique `email` |
| `accounts` | TikTok username, overlay token, active game, `is_active`, `tiktok_enabled`, game rotation | unique `tiktok_username`, unique `overlay_token` |
| `account_game_configs` | Settings an account changed for a game | primary key (`account_id`, `game_id`) |
| `game_state_snapshots` | Saved state of a running game, with the game version | primary key (`account_id`, `game_id`) |
| `matches` | Finished matches and their result | index (`account_id`, `game_id`, `ended_at` desc) |
| `leaderboard_entries` | Daily and all-time scores | unique (`account_id`, `game_id`, `scope`, `period`, `metric`, `user_unique_id`), index for the top list |

- `tiktok_enabled` is what the connect and disconnect buttons change. When it is off,
  the account runs with the simulator only.
- If the version of a game has changed since a snapshot was saved, the snapshot is
  ignored and the game starts fresh.
- `period` is the day for daily scores (`2026-11-19`, by `TZ`) and empty for all-time ones.
- Team wins are in the same table, with `user_unique_id` set to `team:red` for example.

Migrations run on start behind `pg_advisory_lock`. `pnpm db:migrate` calls the same function.

## Life of an account

- An active account has a runtime and a running game. If `tiktok_enabled` is on, it
  also tries to connect to TikTok. An inactive account uses no resources.
- `MAX_ACTIVE_ACCOUNTS` limits how many can be active. Above it, activation is refused.
- The state of a game is saved every 5 seconds and on shutdown. On start, active
  accounts continue from it.
- After a change of game the new one starts from the beginning.
- Accounts connect one by one through a queue. An account that is not live is tried
  again every minute, and one that hit the signature limit waits longer.

## API

Admin, with the session cookie:

- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/me`
- `GET /api/games`: id, name, description, settings as JSON Schema, defaults, commands, presets
- `GET|POST /api/accounts`, `PATCH|DELETE /api/accounts/:id`
- `POST /api/accounts/:id/{activate,deactivate,connect,disconnect,rotate-token}`
- `PUT /api/accounts/:id/game`, `PUT /api/accounts/:id/rotation`
- `GET|PUT|DELETE /api/accounts/:id/config`, where `DELETE` goes back to the defaults
- `POST /api/accounts/:id/command`
- `POST /api/accounts/:id/sim`, `POST /api/accounts/:id/sim/crowd`
- `GET /api/accounts/:id/{events,leaderboard,matches}`

Public: `/o/:token` (overlay), `/avatar?u=`, `/healthz`, `/readyz`.

Socket.IO:

- **Overlay:** connects with its token and joins only the room of its account. It
  receives `game:changed`, `snapshot`, `fx`, `ticker`, `sound` and `streak`. When the
  token is renewed, open overlays are disconnected.
- **Admin:** the `/admin` namespace, with the session cookie. Account status, live
  score and the event log.

## Choices worth knowing

- The settings form in the panel is built from the zod schema of the game
  (`z.toJSONSchema`) by a small form component, without a form library.
- A snapshot is the full state, sent 10 times a second. Sending only the changes has
  not been needed so far.
- `bcryptjs` is used instead of `bcrypt`, so the Alpine image needs no native build.
- The avatar proxy only fetches from TikTok's own CDN domains.
- The overlay reuses sprites by user id and caches avatar textures instead of
  creating them again for each snapshot.
- In development Vite (5173) forwards `/api`, `/socket.io` and `/avatar` to the server
  (3100). In production the server also serves the web build, from one container.
