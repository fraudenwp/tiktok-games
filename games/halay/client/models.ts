import * as THREE from 'three';
import { canvasTexture, merge, paint, place, vertexColored, type Geo } from '../../shared/geo';
import { createCharacter, headParts, type Look, type Wardrobe } from '../../shared/people';

export { createCharacter, disposeCharacterAssets, LOOK_COUNT, type CharacterModel } from '../../shared/people';

/*
 * Procedural models for "Mahalle Düğünü": dancers in many outfits, the bride and groom, the davul
 * and zurna players, and the neighbourhood wedding set (dance floor, stage, houses, string lights).
 * Sizes are in metres for a 1.75 m person; the scene scales characters up.
 */

const GOLD = 0xd4af37;

/** Wedding-guest outfits for the halay. */
export const HALAY_WARDROBE: Wardrobe = {
  id: 'halay',
  maleTops: [0xf4f4f0, 0x9cc3e6, 0x8e2b25, 0x2c3e66, 0x4f6b3a, 0xe8d9b0, 0xd46a1f, 0x5d4037],
  maleBottoms: [0x1d1f24, 0x4a4f57, 0x2b3550, 0x3a2e26],
  vests: [null, 0x1a1a1a, 0x5b3a1e, null, 0x6b1f2a, 0x263238],
  dresses: [0xc62828, 0x7b1fa2, 0x00897b, 0x1565c0, 0xd81b60, 0xef6c00, 0xf9a825, 0x2e7d32, 0x6a1b9a, 0xad1457],
  scarves: [null, 0xffffff, 0xf8bbd0, null, 0xffe082, 0x80deea, null, 0xc5e1a5],
  maleBelt: 0x2a1a10,
  femaleBelt: GOLD,
};

// ---------------------------------------------------------------------------------------------
// Bride, groom and the band
// ---------------------------------------------------------------------------------------------

export interface CoupleModel {
  root: THREE.Group;
  /** World position where pinned gold coins fly to. */
  pinTarget(): THREE.Vector3;
  setCoins(n: number): void;
  update(time: number, beat: number): void;
  dispose(): void;
}

const MAX_COINS = 48;

export function createCouple(): CoupleModel {
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => (disposables.push(x), x);
  const mat = keep(vertexColored({ roughness: 0.7 }));

  const brideLook: Look = { female: true, skin: 0xf0c9a5, hair: 0x3b2617, top: 0xffffff, bottom: 0, vest: null, scarf: null, mustache: false, belt: GOLD, apron: null, headband: null };
  const brideParts: Geo[] = [
    ...headParts(brideLook, 1.75),
    paint(place(new THREE.CapsuleGeometry(0.17, 0.3, 4, 14), 0, 1.33, 0, [0, 0, 0], [1, 1, 0.74]), 0xfdfdfd),
    paint(place(new THREE.CylinderGeometry(0.18, 0.66, 1.08, 24), 0, 0.54, 0), 0xfafafa),
    paint(place(new THREE.TorusGeometry(0.66, 0.03, 6, 32), 0, 0.02, 0, [Math.PI / 2, 0, 0]), 0xf0f0f0),
    paint(place(new THREE.TorusGeometry(0.175, 0.032, 8, 24), 0, 1.12, 0, [Math.PI / 2, 0, 0], [1, 0.76, 1]), 0xc62828),
    paint(place(new THREE.TorusGeometry(0.1, 0.014, 6, 18), 0, 1.89, -0.01, [Math.PI / 2.3, 0, 0]), GOLD),
    paint(place(new THREE.SphereGeometry(0.08, 10, 8), 0, 1.86, -0.12), 0x3b2617),
    // sleeves + bouquet
    paint(place(new THREE.CapsuleGeometry(0.055, 0.42, 4, 8), 0.24, 1.25, 0.05, [-0.5, 0, 0.2]), 0xfdfdfd),
    paint(place(new THREE.CapsuleGeometry(0.055, 0.42, 4, 8), -0.24, 1.25, 0.05, [-0.5, 0, -0.2]), 0xfdfdfd),
    paint(place(new THREE.SphereGeometry(0.12, 12, 10), 0, 1.1, 0.3), 0xf48fb1),
    paint(place(new THREE.SphereGeometry(0.06, 8, 6), 0.08, 1.16, 0.34), 0xffffff),
    paint(place(new THREE.SphereGeometry(0.06, 8, 6), -0.07, 1.14, 0.35), 0xffffff),
  ];
  const bride = new THREE.Group();
  const brideMesh = new THREE.Mesh(keep(merge(brideParts)), mat);
  brideMesh.castShadow = true;
  bride.add(brideMesh);
  const veil = new THREE.Mesh(
    keep(new THREE.CylinderGeometry(0.08, 0.55, 1.5, 24, 1, true)),
    keep(new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false })),
  );
  veil.position.set(0, 1.16, -0.12);
  bride.add(veil);

  const groomLook: Look = { female: false, skin: 0xd9a77c, hair: 0x1b1410, top: 0x15151a, bottom: 0x15151a, vest: null, scarf: null, mustache: true, belt: 0x111111, apron: null, headband: null };
  const groomParts: Geo[] = [
    ...headParts(groomLook, 1.78),
    paint(place(new THREE.CapsuleGeometry(0.2, 0.4, 4, 14), 0, 1.32, 0, [0, 0, 0], [1.08, 1, 0.76]), 0x15151a),
    paint(place(new THREE.BoxGeometry(0.12, 0.34, 0.02), 0, 1.42, 0.155), 0xffffff),
    paint(place(new THREE.BoxGeometry(0.04, 0.26, 0.02), 0, 1.4, 0.168), 0xb71c1c),
    paint(place(new THREE.SphereGeometry(0.035, 8, 6), 0.12, 1.5, 0.16), 0xffffff),
    paint(place(new THREE.CapsuleGeometry(0.08, 0.72, 4, 8), 0.1, 0.5, 0), 0x15151a),
    paint(place(new THREE.CapsuleGeometry(0.08, 0.72, 4, 8), -0.1, 0.5, 0), 0x15151a),
    paint(place(new THREE.BoxGeometry(0.12, 0.08, 0.27), 0.1, 0.05, 0.04), 0x050505),
    paint(place(new THREE.BoxGeometry(0.12, 0.08, 0.27), -0.1, 0.05, 0.04), 0x050505),
    paint(place(new THREE.CapsuleGeometry(0.062, 0.48, 4, 8), 0.27, 1.25, 0, [0, 0, 0.08]), 0x15151a),
    paint(place(new THREE.CapsuleGeometry(0.062, 0.48, 4, 8), -0.27, 1.25, 0, [0, 0, -0.08]), 0x15151a),
  ];
  const groom = new THREE.Group();
  const groomMesh = new THREE.Mesh(keep(merge(groomParts)), mat);
  groomMesh.castShadow = true;
  groom.add(groomMesh);

  // pinned gold coins (the "takı") on both chests
  const coinGeo = keep(new THREE.CylinderGeometry(0.045, 0.045, 0.012, 16).rotateX(Math.PI / 2));
  const coinMat = keep(new THREE.MeshStandardMaterial({ color: 0xffd54f, metalness: 0.9, roughness: 0.25, emissive: 0x4a3500 }));
  const coins = [bride, groom].map((who) => {
    const im = new THREE.InstancedMesh(coinGeo, coinMat, MAX_COINS / 2);
    im.count = 0;
    who.add(im);
    return im;
  });
  const m = new THREE.Matrix4();
  for (let i = 0; i < MAX_COINS / 2; i++) {
    const row = Math.floor(i / 6);
    const col = i % 6;
    m.makeTranslation(-0.13 + col * 0.052 + (row % 2) * 0.026, 1.48 - row * 0.065, 0.17 - row * 0.008);
    coins[0].setMatrixAt(i, m);
    m.makeTranslation(-0.13 + col * 0.052 + (row % 2) * 0.026, 1.52 - row * 0.065, 0.19 - row * 0.008);
    coins[1].setMatrixAt(i, m);
  }

  const root = new THREE.Group();
  bride.position.set(0.55, 0, 0);
  groom.position.set(-0.55, 0, 0);
  bride.rotation.y = -0.12;
  groom.rotation.y = 0.12;
  root.add(bride, groom);
  const target = new THREE.Vector3();

  return {
    root,
    pinTarget: () => bride.localToWorld(target.set(0, 1.4, 0.2)),
    setCoins(n) {
      const total = Math.min(MAX_COINS, n);
      coins[0].count = Math.ceil(total / 2);
      coins[1].count = Math.floor(total / 2);
    },
    update(time, beat) {
      const sway = Math.sin((beat / 4) * Math.PI) * 0.04;
      bride.rotation.z = sway;
      groom.rotation.z = -sway;
      veil.rotation.z = Math.sin(time * 1.3) * 0.03;
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

export interface MusicianModel {
  root: THREE.Group;
  update(beat: number, fever: boolean): void;
  dispose(): void;
}

/** Davul player: big double-headed drum on the chest, mallet in one hand, switch in the other. */
export function createDavulcu(): MusicianModel {
  const c = createCharacter(2, HALAY_WARDROBE);
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => (disposables.push(x), x);
  const mat = keep(vertexColored({ roughness: 0.6 }));
  const drum = new THREE.Mesh(
    keep(
      merge([
        paint(place(new THREE.CylinderGeometry(0.34, 0.34, 0.3, 24), 0, 0, 0, [0, 0, Math.PI / 2]), 0xb5763a),
        paint(place(new THREE.CylinderGeometry(0.345, 0.345, 0.012, 24), 0.152, 0, 0, [0, 0, Math.PI / 2]), 0xf1e3c8),
        paint(place(new THREE.CylinderGeometry(0.345, 0.345, 0.012, 24), -0.152, 0, 0, [0, 0, Math.PI / 2]), 0xf1e3c8),
        paint(place(new THREE.TorusGeometry(0.345, 0.018, 6, 24), 0.14, 0, 0, [0, Math.PI / 2, 0]), 0x7a1f1f),
        paint(place(new THREE.TorusGeometry(0.345, 0.018, 6, 24), -0.14, 0, 0, [0, Math.PI / 2, 0]), 0x7a1f1f),
      ]),
    ),
    mat,
  );
  drum.position.set(0, 1.15, 0.34);
  drum.castShadow = true;
  c.body.add(drum);
  const stick = (len: number, r: number, knob: boolean) =>
    new THREE.Mesh(
      keep(
        merge([
          paint(place(new THREE.CylinderGeometry(r, r, len, 8), 0, -len / 2, 0), 0x6d4c2f),
          ...(knob ? [paint(place(new THREE.SphereGeometry(0.06, 10, 8), 0, -len, 0), 0x3e2a1a)] : []),
        ]),
      ),
      mat,
    );
  const mallet = stick(0.36, 0.018, true);
  mallet.position.set(0, -0.6, 0);
  mallet.rotation.x = -1.3;
  c.arms[0].add(mallet);
  const sw = stick(0.4, 0.008, false);
  sw.position.set(0, -0.6, 0);
  sw.rotation.x = -1.2;
  c.arms[1].add(sw);
  c.arms[1].rotation.set(-0.7, 0, -0.55);

  return {
    root: c.root,
    update(beat, fever) {
      // the mallet hits on the big beats (0 and 4), the switch keeps ticking
      const hit = Math.exp(-(beat % 4) * 6);
      c.arms[0].rotation.z = 0.35 + 0.45 * (1 - hit);
      c.arms[0].rotation.x = -0.7 - 0.5 * hit;
      c.arms[1].rotation.z = -0.55 - 0.25 * Math.abs(Math.sin(beat * Math.PI * (fever ? 1 : 0.5)));
      c.body.position.y = Math.abs(Math.sin((beat / 2) * Math.PI)) * 0.04;
      c.body.rotation.z = Math.sin((beat / 4) * Math.PI) * 0.05;
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

/** Zurna player: the conical reed pipe held up to the mouth, swaying with the tune. */
export function createZurnaci(): MusicianModel {
  const c = createCharacter(6, HALAY_WARDROBE);
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => (disposables.push(x), x);
  const zurna = new THREE.Mesh(
    keep(
      merge([
        paint(place(new THREE.CylinderGeometry(0.018, 0.05, 0.42, 12), 0, -0.21, 0), 0x5d3a1a),
        paint(place(new THREE.CylinderGeometry(0.05, 0.1, 0.1, 16), 0, -0.47, 0), 0x4a2c12),
        paint(place(new THREE.TorusGeometry(0.03, 0.006, 6, 12), 0, -0.08, 0, [Math.PI / 2, 0, 0]), GOLD),
      ]),
    ),
    keep(vertexColored({ roughness: 0.5 })),
  );
  zurna.position.set(0, 1.68, 0.16);
  zurna.rotation.x = -1.15;
  c.body.add(zurna);
  c.arms[0].rotation.set(-1.25, 0, 0.35);
  c.arms[1].rotation.set(-1.05, 0, -0.3);
  return {
    root: c.root,
    update(beat, fever) {
      const sway = Math.sin((beat / 8) * Math.PI * 2);
      c.body.rotation.z = sway * (fever ? 0.12 : 0.07);
      c.body.rotation.x = -0.05 + Math.sin((beat / 4) * Math.PI) * 0.04;
      c.body.position.y = Math.abs(Math.sin((beat / 2) * Math.PI)) * 0.03;
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

// ---------------------------------------------------------------------------------------------
// The wedding set
// ---------------------------------------------------------------------------------------------

export const FLOOR_RADIUS = 12;
export const STAGE = { z: -17, top: 1.22 };
const BULB_COLORS = [0xffe082, 0xffb74d, 0xff5252, 0x69f0ae, 0x40c4ff, 0xffffff, 0xea80fc];

export interface WeddingSet {
  root: THREE.Group;
  update(time: number, beat: number, fever: boolean): void;
  dispose(): void;
}

function bannerTexture(): THREE.CanvasTexture {
  return canvasTexture(1024, 160, (g) => {
    const grad = g.createLinearGradient(0, 0, 0, 160);
    grad.addColorStop(0, '#b71c1c');
    grad.addColorStop(1, '#7f0000');
    g.fillStyle = grad;
    g.fillRect(0, 0, 1024, 160);
    g.strokeStyle = '#ffd54f';
    g.lineWidth = 8;
    g.strokeRect(10, 10, 1004, 140);
    g.font = 'bold 96px Georgia, serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#ffe082';
    g.fillText('❤ MUTLULUKLAR ❤', 512, 86);
  });
}

function floorTexture(): THREE.CanvasTexture {
  return canvasTexture(1024, 1024, (g) => {
    g.fillStyle = '#8c7d6b';
    g.fillRect(0, 0, 1024, 1024);
    for (let r = 500, i = 0; r > 20; r -= 48, i++) {
      g.strokeStyle = i % 2 ? '#6f6253' : '#a39480';
      g.lineWidth = 6;
      g.beginPath();
      g.arc(512, 512, r, 0, Math.PI * 2);
      g.stroke();
    }
    g.strokeStyle = 'rgba(80,68,55,0.6)';
    g.lineWidth = 3;
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      g.beginPath();
      g.moveTo(512 + Math.cos(a) * 60, 512 + Math.sin(a) * 60);
      g.lineTo(512 + Math.cos(a) * 510, 512 + Math.sin(a) * 510);
      g.stroke();
    }
    g.fillStyle = '#b8860b';
    g.beginPath();
    g.arc(512, 512, 54, 0, Math.PI * 2);
    g.fill();
  });
}

/** Points along a sagging string between a and b. */
function sagLine(a: THREE.Vector3, b: THREE.Vector3, sag: number, n: number): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = a.clone().lerp(b, t);
    p.y -= Math.sin(t * Math.PI) * sag;
    out.push(p);
  }
  return out;
}

export function createWeddingSet(): WeddingSet {
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => (disposables.push(x), x);
  const root = new THREE.Group();

  // sky dome + stars + moon
  const sky = new THREE.Mesh(
    keep(new THREE.SphereGeometry(600, 32, 16)),
    keep(
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader:
          'varying vec3 vP; void main(){ float h = clamp(vP.y, 0.0, 1.0); vec3 top = vec3(0.02,0.03,0.10); vec3 mid = vec3(0.10,0.07,0.22); vec3 low = vec3(0.35,0.16,0.20); vec3 c = mix(low, mid, smoothstep(0.0, 0.18, h)); c = mix(c, top, smoothstep(0.18, 0.7, h)); gl_FragColor = vec4(c, 1.0); }',
      }),
    ),
  );
  const starPos: number[] = [];
  for (let i = 0; i < 900; i++) {
    const a = Math.random() * Math.PI * 2;
    const y = 0.12 + Math.random() * 0.88;
    const r = Math.sqrt(1 - y * y);
    starPos.push(Math.cos(a) * r * 560, y * 560, Math.sin(a) * r * 560);
  }
  const starGeo = keep(new THREE.BufferGeometry());
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, keep(new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0.85 })));
  const moon = new THREE.Mesh(keep(new THREE.SphereGeometry(14, 24, 16)), keep(new THREE.MeshBasicMaterial({ color: 0xfff6d5 })));
  moon.position.set(-160, 230, -420);
  root.add(sky, stars, moon);

  // ground + dance floor
  const ground = new THREE.Mesh(keep(new THREE.PlaneGeometry(300, 300)), keep(new THREE.MeshStandardMaterial({ color: 0x2b2a30, roughness: 0.95 })));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  const floorTex = keep(floorTexture());
  const floor = new THREE.Mesh(keep(new THREE.CircleGeometry(FLOOR_RADIUS, 72)), keep(new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.8 })));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.02;
  floor.receiveShadow = true;
  root.add(ground, floor);

  // stage with carpet, backdrop and flowers
  const solid: Geo[] = [
    paint(place(new THREE.BoxGeometry(20, STAGE.top, 7), 0, STAGE.top / 2, STAGE.z), 0x3a2a24),
    paint(place(new THREE.BoxGeometry(19.4, 0.04, 6.4), 0, STAGE.top + 0.02, STAGE.z), 0x9e1b1b),
    paint(place(new THREE.BoxGeometry(20.2, STAGE.top, 0.06), 0, STAGE.top / 2, STAGE.z + 3.52), 0x7b1020),
    paint(place(new THREE.BoxGeometry(20.2, 0.1, 0.08), 0, STAGE.top - 0.05, STAGE.z + 3.56), GOLD),
    paint(place(new THREE.BoxGeometry(17, 7.5, 0.3), 0, STAGE.top + 3.75, STAGE.z - 3.2), 0x4a0d18),
    paint(place(new THREE.BoxGeometry(17.4, 0.3, 0.4), 0, STAGE.top + 7.6, STAGE.z - 3.2), GOLD),
    paint(place(new THREE.BoxGeometry(0.3, 7.6, 0.4), 8.6, STAGE.top + 3.8, STAGE.z - 3.2), GOLD),
    paint(place(new THREE.BoxGeometry(0.3, 7.6, 0.4), -8.6, STAGE.top + 3.8, STAGE.z - 3.2), GOLD),
  ];
  for (const side of [-1, 1]) {
    // flower arch beside the couple
    for (let i = 0; i < 14; i++) {
      const a = (i / 13) * Math.PI;
      const col = [0xffffff, 0xf8bbd0, 0xf48fb1, 0xfff3e0][i % 4];
      solid.push(paint(place(new THREE.IcosahedronGeometry(0.36, 1), side * (3.2 + Math.cos(a) * 1.1), STAGE.top + Math.sin(a) * 4.2, STAGE.z - 1.6), col));
    }
    // flower stand at the stage front
    solid.push(paint(place(new THREE.CylinderGeometry(0.5, 0.6, 1.0, 12), side * 7.5, STAGE.top + 0.5, STAGE.z + 2.4), GOLD));
    for (let i = 0; i < 7; i++) {
      const col = [0xff8a80, 0xffffff, 0xf48fb1][i % 3];
      solid.push(paint(place(new THREE.IcosahedronGeometry(0.4, 1), side * 7.5 + Math.cos(i) * 0.4, STAGE.top + 1.3 + (i % 3) * 0.25, STAGE.z + 2.4 + Math.sin(i) * 0.4), col));
    }
  }

  // neighbourhood houses behind and around the floor
  const windows: Geo[] = [];
  const WALLS = [0xf3e5c8, 0xe8c6a0, 0xd7ccc8, 0xffccbc, 0xc5cae9, 0xfff3e0];
  const house = new THREE.Object3D();
  for (let i = 0; i < 22; i++) {
    const a = -2.1 + (i / 21) * 4.2;
    const dist = 34 + (i % 3) * 5;
    const w = 7 + (i % 4) * 1.5;
    const h = 7 + ((i * 7) % 5) * 2.2;
    house.position.set(Math.sin(a) * dist, 0, -Math.cos(a) * dist);
    house.rotation.y = -a;
    house.updateMatrix();
    solid.push(
      paint(place(new THREE.BoxGeometry(w, h, 7), 0, h / 2, 0), WALLS[i % WALLS.length]).applyMatrix4(house.matrix),
      paint(place(new THREE.ConeGeometry(w * 0.75, 3, 4), 0, h + 1.5, 0, [0, Math.PI / 4, 0], [1, 1, 0.75]), 0x8d3b2a).applyMatrix4(house.matrix),
    );
    for (let fy = 0; fy < Math.floor(h / 3.2); fy++) {
      for (let fx = -1; fx <= 1; fx++) {
        const lit = (i * 13 + fy * 7 + fx * 3) % 5 !== 0;
        windows.push(paint(place(new THREE.PlaneGeometry(1.1, 1.4), fx * (w / 3.4), 2 + fy * 3.2, 3.52), lit ? 0xffd27a : 0x2a3140).applyMatrix4(house.matrix));
      }
    }
  }

  // poles for the string lights, only on the far half so nothing blocks the camera
  const POLES = 7;
  const poleTops: THREE.Vector3[] = [];
  for (let i = 0; i < POLES; i++) {
    const a = Math.PI * 0.42 + (i / (POLES - 1)) * Math.PI * 1.16;
    const p = new THREE.Vector3(Math.sin(a) * (FLOOR_RADIUS + 1.5), 8.5, Math.cos(a) * (FLOOR_RADIUS + 1.5));
    poleTops.push(p);
    solid.push(paint(place(new THREE.CylinderGeometry(0.12, 0.16, 8.5, 8), p.x, 4.25, p.z), 0x3b3530));
  }
  const solidMesh = new THREE.Mesh(keep(merge(solid)), keep(vertexColored({ roughness: 0.8 })));
  solidMesh.castShadow = true;
  solidMesh.receiveShadow = true;
  const windowMesh = new THREE.Mesh(keep(merge(windows)), keep(new THREE.MeshBasicMaterial({ vertexColors: true })));
  root.add(solidMesh, windowMesh);

  const bannerTex = keep(bannerTexture());
  const banner = new THREE.Mesh(keep(new THREE.PlaneGeometry(13, 2.03)), keep(new THREE.MeshBasicMaterial({ map: bannerTex })));
  banner.position.set(0, STAGE.top + 6.3, STAGE.z - 3.0);
  root.add(banner);

  // string lights: a ring around the floor plus strings crossing over it to the stage
  const strings: THREE.Vector3[][] = [];
  for (let i = 0; i < POLES - 1; i++) strings.push(sagLine(poleTops[i], poleTops[i + 1], 0.9, 12));
  const stageTop = new THREE.Vector3(0, STAGE.top + 7.8, STAGE.z - 3.2);
  // high strings across the floor (seen in the sky part of the frame)
  strings.push(sagLine(poleTops[0], poleTops[POLES - 1], 2.6, 26), sagLine(poleTops[1], poleTops[POLES - 2], 2.2, 24));
  for (const i of [0, POLES - 1]) strings.push(sagLine(poleTops[i], stageTop, 2.2, 22));
  const wirePts: number[] = [];
  const bulbPts: THREE.Vector3[] = [];
  for (const s of strings) {
    for (let i = 0; i < s.length - 1; i++) wirePts.push(s[i].x, s[i].y, s[i].z, s[i + 1].x, s[i + 1].y, s[i + 1].z);
    for (let i = 1; i < s.length; i++) bulbPts.push(s[i].clone().add(new THREE.Vector3(0, -0.18, 0)));
  }
  const wireGeo = keep(new THREE.BufferGeometry());
  wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wirePts, 3));
  root.add(new THREE.LineSegments(wireGeo, keep(new THREE.LineBasicMaterial({ color: 0x111111 }))));
  const bulbs = new THREE.InstancedMesh(keep(new THREE.SphereGeometry(0.15, 10, 8)), keep(new THREE.MeshBasicMaterial({ color: 0xffffff })), bulbPts.length);
  const bm = new THREE.Matrix4();
  const baseColors = bulbPts.map((_, i) => new THREE.Color(BULB_COLORS[i % BULB_COLORS.length]));
  bulbPts.forEach((p, i) => {
    bm.makeTranslation(p.x, p.y, p.z);
    bulbs.setMatrixAt(i, bm);
    bulbs.setColorAt(i, baseColors[i]);
  });
  root.add(bulbs);

  // red and white pennants along the ring
  const flags: Geo[] = [];
  for (const s of strings.slice(0, POLES - 1)) {
    for (let i = 0; i < s.length - 1; i++) {
      const a = s[i];
      const b = s[i + 1];
      const mid = a.clone().lerp(b, 0.5);
      const tri = new THREE.BufferGeometry();
      tri.setAttribute('position', new THREE.Float32BufferAttribute([a.x, a.y - 0.05, a.z, b.x, b.y - 0.05, b.z, mid.x, mid.y - 0.95, mid.z], 3));
      tri.computeVertexNormals();
      flags.push(paint(tri, i % 2 ? 0xffffff : 0xe30a17));
    }
  }
  root.add(new THREE.Mesh(keep(merge(flags)), keep(vertexColored({ side: THREE.DoubleSide, roughness: 0.9 }))));

  const tmp = new THREE.Color();
  let lastPulse = -1;
  return {
    root,
    update(time, beat, fever) {
      // bulbs twinkle; in coşku they chase around with the beat
      const pulse = Math.floor(beat);
      if (pulse === lastPulse && !fever) return;
      lastPulse = pulse;
      for (let i = 0; i < baseColors.length; i++) {
        const k = fever ? ((i + pulse) % 4 === 0 ? 1.6 : 0.55) : 0.8 + 0.2 * Math.sin(time * 3 + i * 1.7);
        bulbs.setColorAt(i, tmp.copy(baseColors[i]).multiplyScalar(k));
      }
      bulbs.instanceColor!.needsUpdate = true;
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}
