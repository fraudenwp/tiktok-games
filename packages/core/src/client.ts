import type { Application, Container } from 'pixi.js';
import type { LiveUser } from './events';

export type AvatarUser = Pick<LiveUser, 'uniqueId' | 'nickname' | 'avatarUrl'>;

/** Services the overlay shell offers to every game renderer. */
export interface OverlayShell {
  app: Application;
  /** Game layer; the shell's own UI (ticker, combo, status) is drawn above it. */
  root: Container;
  width: 1080;
  height: 1920;
  /** TikTok UI covers these edges; keep critical info out of them (px). */
  safe: { top: number; right: number; bottom: number };
  /** Circular avatar (proxied + cached); falls back to coloured initials. */
  avatar(user: AvatarUser, size: number): Container;
  /** Same avatar drawn on a plain canvas (e.g. for three.js textures); `loaded` resolves after the photo is drawn. */
  avatarCanvas(user: AvatarUser, size: number): { canvas: HTMLCanvasElement; loaded: Promise<boolean> };
  /**
   * Places an element (e.g. a three.js canvas) under the transparent Pixi stage, covering `rect`
   * in stage coordinates; it follows the stage when the window resizes. Returns a remover.
   */
  underlay(el: HTMLElement, rect: { x: number; y: number; w: number; h: number }): () => void;
  sound(id: string): void;
  /** Overlay volume 0..1 (0 when muted via ?muted=1); games that synthesize their own audio use it. */
  volume: number;
  ticker(text: string): void;
  /** 'low' (overlay URL ?q=low): games should skip shadows/antialiasing so weak PCs and LIVE Studio keep up. */
  quality: 'high' | 'low';
  /** Device pixels per stage pixel (sharp rendering when the source is bigger than 1080x1920); 3D scenes should follow it. */
  pixelRatio(): number;
}

export interface GameRenderer<View = unknown> {
  mount(app: Application, shell: OverlayShell): void | Promise<void>;
  onSnapshot(state: View): void;
  onFx(fx: string, payload: unknown): void;
  unmount(): void;
}

export interface GameClientModule {
  createRenderer(): GameRenderer<any>;
}
