import * as THREE from 'three';
import { merge, paint, place, vertexColored, type Geo } from './geo';

/*
 * Procedural people for the dance games: a merged torso + 2 arms + 2 legs (5 draw calls), with
 * outfits picked from a per-game wardrobe. Sizes are metres for a 1.75 m person.
 */

export interface Look {
  female: boolean;
  skin: number;
  hair: number;
  top: number;
  bottom: number;
  vest: number | null;
  scarf: number | null;
  mustache: boolean;
  belt: number;
  /** Striped apron over the skirt (Karadeniz "peştemal"). */
  apron: number | null;
  /** Black headband (Karadeniz "puşi") on men. */
  headband: number | null;
}

export interface Wardrobe {
  id: string;
  maleTops: number[];
  maleBottoms: number[];
  vests: (number | null)[];
  dresses: number[];
  scarves: (number | null)[];
  aprons?: (number | null)[];
  headbands?: (number | null)[];
  maleBelt: number;
  femaleBelt: number;
}

const SKINS = [0xe8b896, 0xd9a77c, 0xc68d62, 0xf0c9a5, 0xb57c55];
const HAIRS = [0x1b1410, 0x3b2617, 0x5a3a22, 0x6e6e6e, 0x231a12];
export const LOOK_COUNT = 24;

export function lookFor(i: number, w: Wardrobe): Look {
  const female = i % 2 === 1;
  const k = Math.floor(i / 2);
  const pick = <T>(list: T[] | undefined, n: number, fallback: T): T => (list?.length ? list[n % list.length] : fallback);
  return {
    female,
    skin: SKINS[(i * 3) % SKINS.length],
    hair: HAIRS[(k * 2 + i) % HAIRS.length],
    top: female ? w.dresses[k % w.dresses.length] : w.maleTops[k % w.maleTops.length],
    bottom: w.maleBottoms[(k * 3) % w.maleBottoms.length],
    vest: female ? null : pick(w.vests, k, null),
    scarf: female ? pick(w.scarves, k * 5, null) : null,
    mustache: !female && k % 3 !== 1,
    belt: female ? w.femaleBelt : w.maleBelt,
    apron: female ? pick(w.aprons, k * 3 + 1, null) : null,
    headband: female ? null : pick(w.headbands, k * 7, null),
  };
}

/** Sphere cap without the face side (for headscarves that leave the face visible). */
function backCap(r: number, open: number, thetaLength = Math.PI): Geo {
  return new THREE.SphereGeometry(r, 18, 12, Math.PI / 2 + open, Math.PI * 2 - open * 2, 0, thetaLength);
}

export function headParts(l: Look, y: number): Geo[] {
  const parts: Geo[] = [
    paint(place(new THREE.CylinderGeometry(0.06, 0.065, 0.12, 10), 0, y - 0.15, 0), l.skin),
    paint(place(new THREE.SphereGeometry(0.13, 18, 14), 0, y, 0, [0, 0, 0], [0.95, 1.06, 1]), l.skin),
    paint(place(new THREE.SphereGeometry(0.026, 8, 6), 0, y - 0.01, 0.126), l.skin),
    paint(place(new THREE.SphereGeometry(0.019, 8, 6), 0.046, y + 0.022, 0.112), 0x111111),
    paint(place(new THREE.SphereGeometry(0.019, 8, 6), -0.046, y + 0.022, 0.112), 0x111111),
    paint(place(new THREE.CapsuleGeometry(0.012, 0.04, 2, 6), 0.046, y + 0.06, 0.112, [0, 0, Math.PI / 2]), l.hair),
    paint(place(new THREE.CapsuleGeometry(0.012, 0.04, 2, 6), -0.046, y + 0.06, 0.112, [0, 0, Math.PI / 2]), l.hair),
  ];
  if (l.female) {
    parts.push(paint(place(new THREE.SphereGeometry(0.022, 8, 6), 0, y - 0.065, 0.112, [0, 0, 0], [1.4, 0.6, 0.8]), 0xb03040));
    if (l.scarf !== null) {
      parts.push(
        paint(place(backCap(0.15, 0.62), 0, y + 0.01, -0.004, [0, 0, 0], [1.03, 1.1, 1.05]), l.scarf),
        paint(place(new THREE.CylinderGeometry(0.11, 0.2, 0.16, 16), 0, y - 0.15, -0.01), l.scarf),
      );
    } else {
      parts.push(
        paint(place(new THREE.SphereGeometry(0.138, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), 0, y + 0.01, -0.01), l.hair),
        paint(place(new THREE.CapsuleGeometry(0.1, 0.24, 4, 10), 0, y - 0.13, -0.08, [0, 0, 0], [1.1, 1, 0.7]), l.hair),
      );
    }
  } else {
    parts.push(paint(place(new THREE.SphereGeometry(0.137, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), 0, y + 0.012, -0.012), l.hair));
    if (l.mustache) parts.push(paint(place(new THREE.CapsuleGeometry(0.016, 0.07, 2, 6), 0, y - 0.045, 0.123, [0, 0, Math.PI / 2]), l.hair));
    if (l.headband !== null) parts.push(paint(place(new THREE.CylinderGeometry(0.142, 0.142, 0.06, 18, 1, true), 0, y + 0.06, -0.005), l.headband));
  }
  return parts;
}

interface LookAssets {
  torso: Geo;
  arm: Geo;
  leg: Geo;
}

const lookCache = new Map<string, LookAssets>();

function lookAssets(l: Look, key: string): LookAssets {
  const hit = lookCache.get(key);
  if (hit) return hit;
  const torso: Geo[] = headParts(l, 1.75);
  if (l.female) {
    torso.push(
      paint(place(new THREE.CapsuleGeometry(0.175, 0.3, 4, 14), 0, 1.33, 0, [0, 0, 0], [1, 1, 0.74]), l.top),
      paint(place(new THREE.CylinderGeometry(0.185, 0.37, 0.66, 18), 0, 0.8, 0), l.top),
      paint(place(new THREE.CylinderGeometry(0.183, 0.183, 0.05, 18), 0, 1.13, 0, [0, 0, 0], [1, 1, 0.78]), l.belt),
      paint(place(new THREE.TorusGeometry(0.07, 0.012, 6, 16), 0, 1.47, 0.11, [0.25, 0, 0]), l.belt),
    );
    if (l.apron !== null) {
      for (let i = 0; i < 4; i++) {
        const y = 1.02 - i * 0.12;
        torso.push(paint(place(new THREE.BoxGeometry(0.32 + i * 0.05, 0.12, 0.02), 0, y, 0.2 + i * 0.03, [-0.18, 0, 0]), i % 2 ? 0xf2e6c9 : l.apron));
      }
    }
  } else {
    torso.push(
      paint(place(new THREE.CapsuleGeometry(0.17, 0.1, 4, 14), 0, 0.98, 0, [0, 0, 0], [1.2, 1, 0.82]), l.bottom),
      paint(place(new THREE.CapsuleGeometry(0.2, 0.36, 4, 14), 0, 1.3, 0, [0, 0, 0], [1.05, 1, 0.74]), l.top),
      paint(place(new THREE.CylinderGeometry(0.19, 0.19, 0.05, 16), 0, 1.08, 0, [0, 0, 0], [1.08, 1, 0.8]), l.belt),
    );
    if (l.vest !== null) torso.push(paint(place(new THREE.CapsuleGeometry(0.205, 0.26, 4, 14), 0, 1.33, -0.004, [0, 0, 0], [1.08, 1, 0.78]), l.vest));
  }
  const arm: Geo[] = [
    paint(place(new THREE.CapsuleGeometry(0.06, 0.24, 4, 8), 0, -0.16, 0), l.top),
    paint(place(new THREE.CapsuleGeometry(0.05, 0.22, 4, 8), 0, -0.43, 0), l.female ? l.top : l.skin),
    paint(place(new THREE.SphereGeometry(0.052, 10, 8), 0, -0.6, 0), l.skin),
  ];
  const leg: Geo[] = l.female
    ? [
        paint(place(new THREE.CapsuleGeometry(0.055, 0.7, 4, 8), 0, -0.47, 0), l.skin),
        paint(place(new THREE.BoxGeometry(0.1, 0.07, 0.22), 0, -0.9, 0.04), 0x5a1010),
      ]
    : [
        paint(place(new THREE.CapsuleGeometry(0.075, 0.72, 4, 8), 0, -0.45, 0), l.bottom),
        paint(place(new THREE.BoxGeometry(0.11, 0.08, 0.25), 0, -0.9, 0.04), 0x111111),
      ];
  const a = { torso: merge(torso), arm: merge(arm), leg: merge(leg) };
  lookCache.set(key, a);
  return a;
}

let sharedMaterial: THREE.MeshStandardMaterial | null = null;
export const characterMaterial = () => (sharedMaterial ??= vertexColored({ roughness: 0.75 }));

let mendilAssets: { geo: Geo; mat: THREE.Material } | null = null;
function mendil() {
  mendilAssets ??= {
    geo: new THREE.PlaneGeometry(0.4, 0.4, 4, 4).translate(0.2, -0.2, 0),
    mat: new THREE.MeshStandardMaterial({ color: 0xd50000, roughness: 0.6, side: THREE.DoubleSide, emissive: 0x330000 }),
  };
  return mendilAssets;
}

export interface CharacterModel {
  root: THREE.Group;
  /** Moves up/down and leans; everything hangs off it. */
  body: THREE.Group;
  /** [+x side, -x side] shoulder pivots; arms hang down (-y) at rotation 0. */
  arms: [THREE.Group, THREE.Group];
  /** [+x side, -x side] hip pivots. */
  legs: [THREE.Group, THREE.Group];
  /** Red handkerchief in the +x hand (only the line leader shows it). */
  mendil: THREE.Mesh;
}

/** A person wearing look `index` of `wardrobe`. */
export function createCharacter(index: number, wardrobe: Wardrobe): CharacterModel {
  const i = ((index % LOOK_COUNT) + LOOK_COUNT) % LOOK_COUNT;
  const a = lookAssets(lookFor(i, wardrobe), `${wardrobe.id}:${i}`);
  const mat = characterMaterial();
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const torso = new THREE.Mesh(a.torso, mat);
  torso.castShadow = true;
  body.add(torso);
  const limb = (geo: Geo, x: number, y: number) => {
    const g = new THREE.Group();
    g.position.set(x, y, 0);
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    g.add(m);
    body.add(g);
    return g;
  };
  const arms: [THREE.Group, THREE.Group] = [limb(a.arm, 0.25, 1.5), limb(a.arm, -0.25, 1.5)];
  const legs: [THREE.Group, THREE.Group] = [limb(a.leg, 0.1, 0.95), limb(a.leg, -0.1, 0.95)];
  const m = mendil();
  const cloth = new THREE.Mesh(m.geo, m.mat);
  cloth.position.set(0, -0.62, 0);
  cloth.visible = false;
  arms[0].add(cloth);
  return { root, body, arms, legs, mendil: cloth };
}

/** Disposes the shared character assets (when a game unmounts). */
export function disposeCharacterAssets() {
  lookCache.forEach((a) => {
    a.torso.dispose();
    a.arm.dispose();
    a.leg.dispose();
  });
  lookCache.clear();
  sharedMaterial?.dispose();
  sharedMaterial = null;
  if (mendilAssets) {
    mendilAssets.geo.dispose();
    mendilAssets.mat.dispose();
    mendilAssets = null;
  }
}
