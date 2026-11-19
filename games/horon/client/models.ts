import * as THREE from 'three';
import { canvasTexture, merge, paint, place, vertexColored, type Geo } from '../../shared/geo';
import { createCharacter, type Wardrobe } from '../../shared/people';

/*
 * Procedural models for "Yayla Horonu": Karadeniz outfits, the kemençe and tulum players, the
 * yayla (green slopes, spruces, wooden houses, a serender, fog) and the things that rain down.
 */

/** Karadeniz dress: black with red/purple, "keşan" headscarves, striped aprons, men in black with puşi. */
export const KARADENIZ_WARDROBE: Wardrobe = {
  id: 'karadeniz',
  maleTops: [0x16161a, 0xf2f2ee, 0x16161a, 0x2b2b31, 0x16161a, 0x5a1414],
  maleBottoms: [0x111114, 0x1b1b20],
  vests: [0x111114, null, 0x3a1010, 0x111114, null],
  dresses: [0x8e1a1a, 0x1a1a1f, 0x5b1f6a, 0xa52a2a, 0x23233a, 0x6d1b3c, 0x7b1414, 0x1d3b2a],
  scarves: [0xe65100, 0xc62828, 0xf9a825, 0xd84315, null, 0xad1457, 0xef6c00],
  aprons: [0xb71c1c, 0x1a237e, 0x4a148c, 0x1b5e20, null],
  headbands: [0x111111, null, 0x111111, 0x2b2b2b],
  maleBelt: 0xb0b6bb,
  femaleBelt: 0xc9a227,
};

export interface MusicianModel {
  root: THREE.Group;
  update(beat: number, tempo: number, solo: boolean): void;
  dispose(): void;
}

/** Kemençe player: the small three-string fiddle held upright, bow sawing fast. */
export function createKemenceci(): MusicianModel {
  const c = createCharacter(0, KARADENIZ_WARDROBE);
  const mat = vertexColored({ roughness: 0.55 });
  const fiddle = new THREE.Mesh(
    merge([
      paint(place(new THREE.SphereGeometry(0.11, 14, 10), 0, 0, 0, [0, 0, 0], [0.8, 1.6, 0.5]), 0x7b3f1c),
      paint(place(new THREE.BoxGeometry(0.05, 0.22, 0.03), 0, 0.27, 0), 0x4e2a12),
      paint(place(new THREE.BoxGeometry(0.08, 0.06, 0.04), 0, 0.4, 0), 0x3a1f0c),
    ]),
    mat,
  );
  fiddle.position.set(0.02, 1.18, 0.3);
  fiddle.rotation.x = -0.2;
  c.body.add(fiddle);
  const bow = new THREE.Mesh(paint(place(new THREE.CylinderGeometry(0.006, 0.006, 0.55, 6), 0, 0, 0, [0, 0, Math.PI / 2]), 0xd7ccc8), mat);
  bow.position.set(0, -0.6, 0.05);
  c.arms[0].add(bow);
  c.arms[1].rotation.set(-1.1, 0, -0.35);
  return {
    root: c.root,
    update(beat, tempo, solo) {
      const speed = solo ? 6 : 3 + tempo;
      c.arms[0].rotation.set(-0.9, Math.sin(beat * Math.PI * speed * 0.25) * 0.25, 0.7 + Math.sin(beat * Math.PI * speed * 0.5) * 0.18);
      c.body.rotation.z = Math.sin((beat / 4) * Math.PI) * (solo ? 0.12 : 0.05);
      c.body.position.y = Math.abs(Math.sin(beat * Math.PI * 0.5)) * (solo ? 0.08 : 0.03);
    },
    dispose() {
      fiddle.geometry.dispose();
      bow.geometry.dispose();
      mat.dispose();
    },
  };
}

/** Tulum player: the goatskin bag under the arm, the pipe at the mouth. */
export function createTulumcu(): MusicianModel {
  const c = createCharacter(4, KARADENIZ_WARDROBE);
  const mat = vertexColored({ roughness: 0.7 });
  const bag = new THREE.Mesh(paint(place(new THREE.SphereGeometry(0.22, 16, 12), 0, 0, 0, [0, 0, 0], [1, 0.75, 0.8]), 0x8d6e63), mat);
  bag.position.set(0.26, 1.33, 0.08);
  c.body.add(bag);
  const pipe = new THREE.Mesh(
    merge([
      paint(place(new THREE.CylinderGeometry(0.018, 0.02, 0.34, 8), 0, -0.17, 0), 0x5d3a1a),
      paint(place(new THREE.CylinderGeometry(0.03, 0.05, 0.08, 10), 0, -0.36, 0), 0x3e2a14),
    ]),
    mat,
  );
  pipe.position.set(0, 1.62, 0.15);
  pipe.rotation.x = -0.9;
  c.body.add(pipe);
  c.arms[0].rotation.set(-0.9, 0, 0.2);
  c.arms[1].rotation.set(-1.0, 0, -0.25);
  return {
    root: c.root,
    update(beat, tempo, solo) {
      bag.scale.setScalar(1 + Math.sin(beat * Math.PI) * (solo ? 0.12 : 0.04));
      c.body.rotation.z = Math.sin((beat / 4) * Math.PI) * (solo ? 0.14 : 0.06);
      c.body.position.y = Math.abs(Math.sin(beat * Math.PI * 0.5)) * (solo ? 0.1 : 0.03) * (1 + tempo * 0.2);
    },
    dispose() {
      bag.geometry.dispose();
      pipe.geometry.dispose();
      mat.dispose();
    },
  };
}

// ---------------------------------------------------------------------------------------------
// The yayla
// ---------------------------------------------------------------------------------------------

export const FLOOR_RADIUS = 12;

export interface YaylaSet {
  root: THREE.Group;
  /** 0 = misty, 1 = sunny. */
  setSun(k: number): void;
  update(): void;
  dispose(): void;
}

function grassTexture(): THREE.CanvasTexture {
  return canvasTexture(512, 512, (g) => {
    g.fillStyle = '#6f8f45';
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 2600; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const r = Math.hypot(x - 256, y - 256) / 256;
      g.fillStyle =
        r < 0.72
          ? `rgba(${120 + Math.random() * 40},${105 + Math.random() * 30},${60 + Math.random() * 20},0.55)`
          : `rgba(60,${110 + Math.random() * 50},40,0.5)`;
      g.fillRect(x, y, 3, 3);
    }
  });
}

function spruce(x: number, z: number, h: number): Geo[] {
  return [
    paint(place(new THREE.CylinderGeometry(0.18, 0.25, h * 0.25, 6), x, h * 0.12, z), 0x4e342e),
    paint(place(new THREE.ConeGeometry(h * 0.28, h * 0.45, 8), x, h * 0.38, z), 0x1f4d2b),
    paint(place(new THREE.ConeGeometry(h * 0.22, h * 0.38, 8), x, h * 0.6, z), 0x24572f),
    paint(place(new THREE.ConeGeometry(h * 0.15, h * 0.3, 8), x, h * 0.8, z), 0x2b6236),
  ];
}

function yaylaHouse(m: THREE.Matrix4, w: number, d: number): Geo[] {
  const parts: Geo[] = [
    paint(place(new THREE.BoxGeometry(w, 1.6, d), 0, 0.8, 0), 0x8a8780),
    paint(place(new THREE.BoxGeometry(w, 2.4, d), 0, 2.8, 0), 0x7a4a2a),
    paint(place(new THREE.CylinderGeometry(d * 0.62, d * 0.62, w + 0.6, 3, 1), 0, 4.5, 0, [0, 0, Math.PI / 2], [1, 0.55, 1]), 0xa7adb2),
    paint(place(new THREE.BoxGeometry(0.8, 0.9, 0.05), -w * 0.25, 2.9, d / 2 + 0.03), 0x2a1d12),
    paint(place(new THREE.BoxGeometry(0.8, 0.9, 0.05), w * 0.25, 2.9, d / 2 + 0.03), 0xffd27a),
    paint(place(new THREE.BoxGeometry(0.9, 1.4, 0.05), 0, 0.7, d / 2 + 0.03), 0x3e2716),
  ];
  return parts.map((p) => p.applyMatrix4(m));
}

export function createYaylaSet(): YaylaSet {
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => (disposables.push(x), x);
  const root = new THREE.Group();

  const skyMat = keep(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { sun: { value: 0 } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader:
        'uniform float sun; varying vec3 vP; void main(){ float h = clamp(vP.y, 0.0, 1.0); vec3 mistTop = vec3(0.62,0.70,0.74); vec3 mistLow = vec3(0.86,0.89,0.88); vec3 sunTop = vec3(0.32,0.58,0.88); vec3 sunLow = vec3(0.82,0.9,0.96); vec3 top = mix(mistTop, sunTop, sun); vec3 low = mix(mistLow, sunLow, sun); gl_FragColor = vec4(mix(low, top, smoothstep(0.0, 0.6, h)), 1.0); }',
    }),
  );
  root.add(new THREE.Mesh(keep(new THREE.SphereGeometry(600, 32, 16)), skyMat));

  const ground = new THREE.Mesh(keep(new THREE.PlaneGeometry(400, 400)), keep(new THREE.MeshStandardMaterial({ color: 0x4f7a37, roughness: 1 })));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  const grassTex = keep(grassTexture());
  const floor = new THREE.Mesh(keep(new THREE.CircleGeometry(FLOOR_RADIUS, 64)), keep(new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1 })));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.02;
  floor.receiveShadow = true;
  root.add(ground, floor);

  const solid: Geo[] = [];
  // rolling green slopes and far mountains with snowy tops
  const hills: [number, number, number, number, number][] = [
    [-70, -90, 60, 0.35, 0x4d7a35],
    [40, -110, 75, 0.4, 0x46733a],
    [-20, -150, 90, 0.45, 0x3f6a33],
    [90, -70, 50, 0.32, 0x55833d],
    [-110, -50, 55, 0.3, 0x4a7836],
  ];
  for (const [x, z, r, sy, col] of hills) {
    solid.push(paint(place(new THREE.SphereGeometry(r, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), x, 0, z, [0, 0, 0], [1, sy, 1]), col));
  }
  const mountains: [number, number, number, number][] = [
    [-120, -260, 110, 130],
    [30, -300, 140, 160],
    [170, -250, 100, 120],
    [-30, -330, 120, 150],
  ];
  for (const [x, z, r, h] of mountains) {
    solid.push(paint(place(new THREE.ConeGeometry(r, h, 7), x, h / 2 - 5, z), 0x47604f));
    solid.push(paint(place(new THREE.ConeGeometry(r * 0.28, h * 0.28, 7), x, h - 5 - h * 0.14 + 0.5, z), 0xe8ecef));
  }
  // spruces on the slopes (none in front of the camera)
  for (let i = 0; i < 90; i++) {
    const a = -2.4 + (i / 89) * 4.8 + Math.sin(i * 7.3) * 0.05;
    const dist = 26 + ((i * 37) % 60);
    const x = Math.sin(a) * dist;
    const z = -Math.cos(a) * dist;
    if (z > 6) continue;
    solid.push(...spruce(x, z, 7 + ((i * 13) % 7)));
  }
  // wooden yayla houses on stone bases with tin roofs
  const m = new THREE.Matrix4();
  const houses: [number, number, number][] = [
    [-22, -26, 0.5],
    [-12, -34, 0.2],
    [6, -38, -0.1],
    [20, -30, -0.4],
    [30, -20, -0.8],
  ];
  for (const [x, z, ry] of houses) {
    m.compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(1.4, 1.4, 1.4));
    solid.push(...yaylaHouse(m, 4.5, 4));
  }
  // a serender (stilted granary)
  const sx = -30;
  const sz = -14;
  for (const [px, pz] of [
    [-1.2, -1.2],
    [1.2, -1.2],
    [-1.2, 1.2],
    [1.2, 1.2],
  ]) {
    solid.push(paint(place(new THREE.CylinderGeometry(0.18, 0.18, 3, 6), sx + px, 1.5, sz + pz), 0x5d4037));
  }
  solid.push(
    paint(place(new THREE.CylinderGeometry(1.15, 1.15, 0.25, 12), sx, 3.05, sz), 0x4e342e),
    paint(place(new THREE.BoxGeometry(3.2, 2.2, 3.2), sx, 4.3, sz), 0x8d5a34),
    paint(place(new THREE.ConeGeometry(2.9, 1.8, 4), sx, 6.3, sz, [0, Math.PI / 4, 0]), 0x9ea4a8),
  );
  // wooden fence around the back of the floor
  const fenceR = FLOOR_RADIUS + 3.5;
  for (let i = 0; i <= 26; i++) {
    const a = Math.PI * 0.55 + (i / 26) * Math.PI * 0.9;
    const x = Math.sin(a) * fenceR;
    const z = Math.cos(a) * fenceR;
    solid.push(paint(place(new THREE.BoxGeometry(0.16, 1.3, 0.16), x, 0.65, z), 0x6d4c33));
    if (i === 26) continue;
    const a2 = Math.PI * 0.55 + ((i + 1) / 26) * Math.PI * 0.9;
    const x2 = Math.sin(a2) * fenceR;
    const z2 = Math.cos(a2) * fenceR;
    const len = Math.hypot(x2 - x, z2 - z);
    const ang = Math.atan2(x2 - x, z2 - z);
    for (const y of [0.55, 1.05]) solid.push(paint(place(new THREE.BoxGeometry(0.08, 0.1, len), (x + x2) / 2, y, (z + z2) / 2, [0, ang, 0]), 0x7b5a3c));
  }
  const solidMesh = new THREE.Mesh(keep(merge(solid)), keep(vertexColored({ roughness: 0.9 })));
  solidMesh.castShadow = true;
  solidMesh.receiveShadow = true;
  root.add(solidMesh);

  // drifting mist banks (Karadeniz sisi)
  const mistMat = keep(new THREE.MeshBasicMaterial({ color: 0xf4f6f6, transparent: true, opacity: 0.32, depthWrite: false }));
  const mistGeo = keep(new THREE.SphereGeometry(1, 16, 10));
  const mists = Array.from({ length: 9 }, (_, i) => {
    const mesh = new THREE.Mesh(mistGeo, mistMat);
    mesh.scale.set(28 + (i % 3) * 10, 4 + (i % 2) * 2, 12);
    mesh.position.set(-120 + i * 30, 10 + (i % 4) * 5, -70 - (i % 3) * 30);
    root.add(mesh);
    return mesh;
  });

  return {
    root,
    setSun(k) {
      skyMat.uniforms.sun.value = k;
      mistMat.opacity = 0.32 * (1 - k * 0.8);
    },
    update() {
      mists.forEach((mm, i) => {
        mm.position.x += 0.02 * (1 + (i % 3) * 0.4);
        if (mm.position.x > 160) mm.position.x = -160;
      });
    },
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

// ---------------------------------------------------------------------------------------------
// Things that rain down (gifts and poll results)
// ---------------------------------------------------------------------------------------------

export type PropKind = 'hamsi' | 'misir' | 'cay' | 'kahve' | 'borek' | 'kuymak';

export function createProps() {
  const mat = vertexColored({ roughness: 0.45, metalness: 0.2 });
  const geos: Record<PropKind, Geo> = {
    hamsi: merge([
      paint(place(new THREE.SphereGeometry(0.12, 12, 8), 0, 0, 0, [0, 0, 0], [0.7, 0.9, 4]), 0x9fb6c8),
      paint(place(new THREE.SphereGeometry(0.1, 10, 6), 0, 0.03, 0, [0, 0, 0], [0.5, 0.6, 4]), 0x3d5a73),
      paint(place(new THREE.ConeGeometry(0.12, 0.2, 4), 0, 0, -0.55, [-Math.PI / 2, 0, 0], [0.3, 1, 1]), 0x6f8aa0),
      paint(place(new THREE.SphereGeometry(0.025, 6, 4), 0.05, 0.03, 0.4), 0x111111),
    ]),
    misir: merge([
      paint(place(new THREE.BoxGeometry(0.7, 0.28, 0.7), 0, 0, 0), 0xf2c14e),
      paint(place(new THREE.BoxGeometry(0.72, 0.06, 0.72), 0, 0.15, 0), 0xb7791f),
    ]),
    cay: merge([
      paint(place(new THREE.CylinderGeometry(0.13, 0.09, 0.34, 14), 0, 0, 0), 0xa33a12),
      paint(place(new THREE.CylinderGeometry(0.22, 0.2, 0.03, 16), 0, -0.18, 0), 0xffffff),
    ]),
    kahve: merge([
      paint(place(new THREE.CylinderGeometry(0.15, 0.12, 0.2, 14), 0, 0, 0), 0xffffff),
      paint(place(new THREE.CylinderGeometry(0.14, 0.14, 0.02, 14), 0, 0.1, 0), 0x3e2416),
      paint(place(new THREE.CylinderGeometry(0.24, 0.22, 0.03, 16), 0, -0.11, 0), 0xffffff),
    ]),
    borek: merge([
      paint(place(new THREE.BoxGeometry(0.8, 0.22, 0.55), 0, 0, 0), 0xe0a645),
      paint(place(new THREE.BoxGeometry(0.82, 0.05, 0.57), 0, 0.12, 0), 0xc47f24),
    ]),
    kuymak: merge([
      paint(place(new THREE.CylinderGeometry(0.4, 0.36, 0.1, 18), 0, 0, 0), 0x2b2b2b),
      paint(place(new THREE.CylinderGeometry(0.36, 0.36, 0.04, 18), 0, 0.05, 0), 0xffd54f),
    ]),
  };
  return {
    make: (kind: PropKind, scale = 1.6) => () => {
      const mesh = new THREE.Mesh(geos[kind], mat);
      mesh.scale.setScalar(scale);
      return mesh;
    },
    dispose() {
      Object.values(geos).forEach((g) => g.dispose());
      mat.dispose();
    },
  };
}
