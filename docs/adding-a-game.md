# Adding a game

A game is a folder under `games/<id>/` and one line in `games/registry.ts`. The
server, the panel and the overlay shell do not need to change.

## 1. Copy the template

```bash
cp -r games/_template games/quiz
```

```
games/quiz/
├─ server/index.ts   # GameDefinition: settings, defaults, game engine
├─ client/index.ts   # GameRenderer: drawing with PixiJS
└─ test/*.test.ts    # vitest
```

## 2. Id and name

In `server/index.ts`:

```ts
export default defineGame<Config, State, View>({
  id: 'quiz',                   // same as the folder name and the id in the registry
  name: 'Bilgi Yarışması',      // shown in the panel
  description: '...',
  version: 1,                   // raise it when State or Config changes shape, old snapshots are then dropped
  configSchema,                 // zod schema, the panel builds its form from it (.describe() is the label)
  defaultConfig,
  createGame(ctx, restoredState) { ... },
  commands: [{ id: 'next_question', label: 'Sonraki soru' }],        // optional extra commands
  simulatorPresets: [{ id: 'correct', label: 'Doğru cevap', events: [{ type: 'chat', comment: 'A' }] }],
  leaderboards: [{ metric: 'points', label: 'Puan tablosu' }],
});
```

## 3. Register it

In `games/registry.ts`:

```ts
{ id: 'quiz', server: () => import('./quiz/server/index'), client: () => import('./quiz/client/index') },
```

Restart the server and the game shows up in the panel.

## 4. Write the engine (server)

`createGame(ctx, restoredState)` returns a `GameInstance`:

| Method | Called |
|---|---|
| `onEvent(e)` | For every event: `chat`, `gift`, `like`, `follow`, `share`, `join`. Gift streaks arrive merged: `coins = diamondCount * repeatCount` |
| `onStreak?(p)` | While a gift streak is going on. Optional, the shell already draws the combo counter |
| `tick(dtMs)` | 20 times a second |
| `getSnapshot()` | For the state the overlay needs, about 10 times a second and only sent when it changed |
| `serialize?()` | For the full state to save, `getSnapshot()` if missing. Comes back as `restoredState` after a restart |
| `getSummary?()` | For the one-line summary on the panel card |
| `onAdminCommand(cmd)` | For `start`, `pause`, `resume`, `reset` and your own commands |
| `onConfigChange()` | After a settings change. `ctx.config` is already up to date |
| `dispose()` | When the game is changed or the account is turned off |

`ctx` gives you:

- `config`: the defaults with the account's own changes on top
- `rng`: seeded random generator, repeatable in tests
- `emit(fx, payload)`: a one-time effect
- `ticker(text)`: a line for the commentary ticker
- `sound(id)`: plays `public/sfx/<id>.mp3`
- `store`: leaderboards and match history, already limited to this account and game
- `log`

Rules:

- Keep the state plain JSON, without Map, Set or Date. Saving and restoring then work by themselves.
- Move time forward in `tick(dt)`, not with `setTimeout`. Pausing and testing stay simple.
- Use only `ctx.rng` for randomness.
- Use `ctx.store`, never the database directly.
- `@canli/core` has shared helpers: `teamFromComment`, `ensureTeam`, `smallestTeam`
  for teams, `addContribution` and `roleAt` for roles by coins sent, and `hasWord`.

## 5. Write the renderer (client)

`client/index.ts` exports `createRenderer()`:

```ts
export function createRenderer(): GameRenderer<View> {
  return {
    mount(app, shell) { /* draw into shell.root, animate with app.ticker */ },
    onSnapshot(view) { /* apply the latest state */ },
    onFx(fx, payload) { /* one-time effects */ },
    unmount() { /* remove the ticker, destroy the container */ },
  };
}
```

| `shell` | |
|---|---|
| `shell.avatar(user, size)` | Round avatar, cached. Shows initials if the picture cannot be loaded |
| `shell.sound(id)` | Plays a sound |
| `shell.ticker(text)` | Writes to the commentary ticker |
| `shell.safe` | The area TikTok does not cover. Keep important things within `x < 940` and `y < 1440` |

The shell takes care of the ticker, the combo counter, sound and reconnecting.

**3D games.** The Pixi scene is always transparent. Put a three.js canvas under it
with `shell.underlay(canvas, { x, y, w, h })`, in scene coordinates, and render the
3D scene from `app.ticker` so that there is one loop. For avatars,
`shell.avatarCanvas(user, size)` returns a canvas: use it as a `CanvasTexture` and
set `needsUpdate = true` once `loaded` resolves. See `games/futbol/client/scene3d.ts`.

**Performance.** Do not create objects for each snapshot. Keep sprites by user id,
reuse them, and update texts only when they change.

## 6. Write tests

`createTestContext`, `testEvent` and `MemoryGameStore` from `@canli/core/testing` let
you test the engine without a database or sockets. The end-to-end test in the
template uses the real path from a simulator event to a snapshot (`simToRaw` →
`EventPipeline` → `GameHost`). Copy it and adapt it.

```bash
pnpm test
```

## 7. Try it

1. `pnpm dev`
2. Open the account in the panel and pick the game.
3. Play it with the simulator. No TikTok connection is needed.
