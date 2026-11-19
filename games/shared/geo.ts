import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/*
 * Helpers for procedural three.js models: many parts are painted, placed and merged into one
 * vertex-coloured geometry per material, so a detailed model costs only a few draw calls.
 */

export type Geo = THREE.BufferGeometry;

/** Normalizes a part (non-indexed, position/normal/uv only) and paints it a single vertex colour. */
export function paint(geo: Geo, hex: number): Geo {
  const g = geo.index ? geo.toNonIndexed() : geo;
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  g.clearGroups();
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

/** Scale, rotate (X, Y, Z order) then move a geometry in place. */
export function place(geo: Geo, x: number, y: number, z: number, rot: [number, number, number] = [0, 0, 0], scale?: [number, number, number]): Geo {
  if (scale) geo.scale(...scale);
  if (rot[0]) geo.rotateX(rot[0]);
  if (rot[1]) geo.rotateY(rot[1]);
  if (rot[2]) geo.rotateZ(rot[2]);
  geo.translate(x, y, z);
  return geo;
}

export function merge(parts: Geo[]): Geo {
  const g = mergeGeometries(parts, false);
  if (!g) throw new Error('model merge failed');
  parts.forEach((p) => p.dispose());
  return g;
}

export const vertexColored = (opts: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.05, ...opts });

export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
