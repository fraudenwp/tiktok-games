import * as THREE from 'three';
import type { LiveUser } from '@canli/core';
import type { OverlayShell } from '@canli/core/client';

/**
 * Name tags for three.js games: avatar + nickname drawn on a canvas, cached per user (LRU).
 * Use the texture on a Sprite with depthTest off so tags stay readable above the scene.
 */
export function createLabelCache(shell: OverlayShell, max = 150) {
  const cache = new Map<string, THREE.CanvasTexture>();

  function get(u: LiveUser): THREE.CanvasTexture {
    const key = `${u.userId}|${u.nickname}`;
    const hit = cache.get(key);
    if (hit) {
      cache.delete(key);
      cache.set(key, hit);
      return hit;
    }
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const g = c.getContext('2d')!;
    const av = shell.avatarCanvas(u, 104);
    const paint = () => {
      g.clearRect(0, 0, 512, 128);
      g.fillStyle = 'rgba(0,0,0,0.65)';
      g.beginPath();
      g.roundRect(4, 8, 504, 112, 56);
      g.fill();
      g.drawImage(av.canvas, 12, 12);
      g.fillStyle = '#ffffff';
      g.font = 'bold 54px Arial';
      g.textBaseline = 'middle';
      g.fillText(u.nickname.slice(0, 14), 130, 66, 366);
    };
    paint();
    const texture = new THREE.CanvasTexture(c);
    texture.colorSpace = THREE.SRGBColorSpace;
    void av.loaded.then((ok) => {
      if (!ok) return;
      paint();
      texture.needsUpdate = true;
    });
    cache.set(key, texture);
    if (cache.size > max) {
      const [oldKey, old] = cache.entries().next().value!;
      cache.delete(oldKey);
      old.dispose(); // three re-uploads it if a sprite still uses it
    }
    return texture;
  }

  /** A sprite showing a name tag; `show(user)` (re)assigns it, `show(null)` hides it. */
  function sprite(scale = 13) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true }));
    s.scale.set(scale, scale / 4, 1);
    s.renderOrder = 10;
    s.visible = false;
    let key = '';
    return {
      sprite: s,
      show(user: LiveUser | null) {
        s.visible = !!user;
        if (!user) return;
        const k = `${user.userId}|${user.nickname}`;
        if (k === key) return;
        key = k;
        s.material.map = get(user);
        s.material.needsUpdate = true;
      },
      dispose() {
        s.material.dispose();
      },
    };
  }

  return {
    get,
    sprite,
    dispose() {
      cache.forEach((t) => t.dispose());
      cache.clear();
    },
  };
}
