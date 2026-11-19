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
  sound(id: string): void;
  ticker(text: string): void;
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
