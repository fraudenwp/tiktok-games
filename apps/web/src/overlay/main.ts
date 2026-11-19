import { Application } from 'pixi.js';
import { io } from 'socket.io-client';
import type { OverlayServerEvents } from '@canli/core';
import type { GameRenderer } from '@canli/core/client';
import { games } from '@canli/games/registry';
import { createShell } from './shell';

const params = new URLSearchParams(location.search);
const token = location.pathname.split('/').filter(Boolean)[1] ?? params.get('token') ?? '';
const transparent = params.get('transparent') === '1';
// ?q=low: no shadows / antialiasing, never above 1x resolution. ?fps=N: frame cap (default 30 = the stream's rate).
const quality = params.get('q') === 'low' ? 'low' : 'high';
const fps = Math.max(10, Math.min(60, Number(params.get('fps')) || 30));

// The Pixi stage is always transparent so games can put a 3D canvas underneath (shell.underlay);
// the page background provides the default backdrop.
document.body.style.background = transparent ? 'transparent' : '#0b1220';
const app = new Application();
await app.init({
  width: 1080,
  height: 1920,
  backgroundAlpha: 0,
  antialias: quality === 'high',
  resolution: 1,
  powerPreference: 'high-performance',
});
// rendering faster than the stream sends frames only costs CPU/GPU
app.ticker.maxFPS = fps;
document.body.appendChild(app.canvas);

const shell = createShell(app, {
  muted: params.get('muted') === '1',
  volume: Math.max(0, Math.min(1, Number(params.get('volume') ?? 0.8))),
  quality,
});

/**
 * Keeps the 1080x1920 stage fully visible in any window and renders at the window's real pixel size,
 * so a source bigger than 1080x1920 (or a HiDPI screen) stays sharp instead of being upscaled.
 */
function fit() {
  const scale = Math.min(window.innerWidth / 1080, window.innerHeight / 1920);
  // real device pixels per stage pixel; low quality only refuses to go above 1:1, never below the screen's pixels
  const device = scale * (window.devicePixelRatio || 1);
  const ratio = quality === 'low' ? Math.min(1, device) : Math.min(2, Math.max(1, device));
  app.renderer.resize(1080, 1920, ratio);
  app.canvas.style.width = `${1080 * scale}px`;
  app.canvas.style.height = `${1920 * scale}px`;
  shell.setPixelRatio(ratio);
}
fit();
window.addEventListener('resize', fit);

let renderer: GameRenderer | null = null;
let currentGame: string | null = null;
let lastSnapshot: { gameId: string; state: unknown } | null = null;
let chain = Promise.resolve();

/** Unmounts the old renderer and dynamically loads the new game's renderer; the URL never changes. */
async function switchTo(gameId: string) {
  if (gameId === currentGame) return;
  currentGame = gameId;
  renderer?.unmount();
  renderer = null;
  shell.root.removeChildren().forEach((c) => c.destroy({ children: true }));
  const entry = games.find((g) => g.id === gameId);
  if (!entry) {
    shell.message(`Bilinmeyen oyun: ${gameId}`);
    return;
  }
  shell.message(null);
  const mod = await entry.client();
  if (currentGame !== gameId) return;
  const next = mod.createRenderer();
  await next.mount(app, shell.api);
  renderer = next;
  if (lastSnapshot?.gameId === gameId) next.onSnapshot(lastSnapshot.state);
}

if (!token) {
  shell.message('Overlay adresi eksik. Panelden URL kopyalayın.');
} else {
  const socket = io({ auth: { overlayToken: token }, transports: ['websocket'], reconnectionDelayMax: 5000 });
  const on = <K extends keyof OverlayServerEvents>(event: K, fn: OverlayServerEvents[K]) =>
    socket.on(event as string, fn as (...args: unknown[]) => void);

  on('game:changed', ({ gameId }) => {
    chain = chain.then(() => switchTo(gameId)).catch((err) => console.error(err));
  });
  on('snapshot', (p) => {
    lastSnapshot = p;
    if (renderer && p.gameId === currentGame) renderer.onSnapshot(p.state);
  });
  on('fx', (p) => {
    if (renderer && p.gameId === currentGame) renderer.onFx(p.fx, p.payload);
  });
  on('ticker', ({ text }) => shell.ticker(text));
  on('sound', ({ id }) => shell.sound(id));
  on('streak', (p) => shell.combo(p));

  socket.on('connect', () => {
    shell.setConnected(true);
    shell.message(null);
  });
  socket.on('disconnect', (reason) => {
    shell.setConnected(false);
    // Server-side disconnects (token rotated, restart) are not retried automatically by socket.io.
    if (reason === 'io server disconnect') setTimeout(() => socket.connect(), 3000);
  });
  socket.on('connect_error', (err) => {
    shell.setConnected(false);
    const invalid = err.message === 'invalid_token';
    if (invalid) shell.message('Geçersiz overlay adresi. Panelden güncel URL\'yi alın.');
    // Middleware errors stop socket.io's own retries; keep trying (slowly for a bad token).
    setTimeout(() => socket.connect(), invalid ? 30_000 : 3000);
  });
}
