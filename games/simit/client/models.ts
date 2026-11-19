import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/*
 * Procedural models for "Simit Kapmaca". Every model is built from many parts that are merged into
 * one vertex-coloured geometry per material, so a detailed gull or ferry costs only a few draw calls.
 */

type Geo = THREE.BufferGeometry;

/** Normalizes a part (non-indexed, position/normal/uv only) and paints it a single vertex colour. */
function paint(geo: Geo, hex: number): Geo {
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
function place(geo: Geo, x: number, y: number, z: number, rot: [number, number, number] = [0, 0, 0], scale?: [number, number, number]): Geo {
  if (scale) geo.scale(...scale);
  if (rot[0]) geo.rotateX(rot[0]);
  if (rot[1]) geo.rotateY(rot[1]);
  if (rot[2]) geo.rotateZ(rot[2]);
  geo.translate(x, y, z);
  return geo;
}

function merge(parts: Geo[]): Geo {
  const g = mergeGeometries(parts, false);
  if (!g) throw new Error('model merge failed');
  parts.forEach((p) => p.dispose());
  return g;
}

const vertexColored = (opts: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.05, ...opts });

/** Flat slab extruded from a top-down outline (shape x = world x, shape y = world -z) between two heights. */
function slab(shape: THREE.Shape, y0: number, y1: number): Geo {
  const g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false, curveSegments: 14 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0, 0);
  return g;
}

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------------------------------------------------------------------------------------
// Gull
// ---------------------------------------------------------------------------------------------

interface GullAssets {
  body: Geo;
  inner: Geo;
  outer: Geo;
  crown: Geo;
  material: THREE.MeshStandardMaterial;
  crownMaterial: THREE.MeshStandardMaterial;
}

let gullAssets: GullAssets | null = null;

function wingGeometry(points: [number, number][], hex: number): Geo {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false });
  g.rotateX(Math.PI / 2); // shape y -> +z (leading edge forward), thickness downward
  return paint(g, hex);
}

function getGullAssets(): GullAssets {
  if (gullAssets) return gullAssets;
  const WHITE = 0xf5f7f8;
  const MANTLE = 0xb4c0c8;
  const BLACK = 0x15181a;
  const BEAK = 0xf2c230;
  const SPOT = 0xd84315;
  const LEG = 0xf08a24;

  // body: lathe profile (radius, length) revolved around the long axis, facing +z
  const profile = [
    [0, -1.25],
    [0.2, -1.08],
    [0.36, -0.65],
    [0.46, -0.1],
    [0.45, 0.35],
    [0.35, 0.78],
    [0.18, 1.04],
    [0, 1.12],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const body = new THREE.LatheGeometry(profile, 16);
  body.rotateX(Math.PI / 2);
  const mantle = place(new THREE.SphereGeometry(0.43, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0, 0.1, -0.15, [0, 0, 0], [1, 0.55, 2.1]);
  const head = place(new THREE.SphereGeometry(0.34, 16, 12), 0, 0.34, 1.02);
  const eyeL = place(new THREE.SphereGeometry(0.065, 8, 6), 0.24, 0.44, 1.17);
  const eyeR = place(new THREE.SphereGeometry(0.065, 8, 6), -0.24, 0.44, 1.17);
  const beak = place(new THREE.ConeGeometry(0.1, 0.52, 10), 0, 0.27, 1.56, [Math.PI / 2, 0, 0]);
  const spot = place(new THREE.SphereGeometry(0.05, 6, 4), 0, 0.21, 1.55);
  const tailShape = new THREE.Shape([
    new THREE.Vector2(-0.3, 0),
    new THREE.Vector2(0.3, 0),
    new THREE.Vector2(0.5, 0.82),
    new THREE.Vector2(0.18, 0.66),
    new THREE.Vector2(0, 0.74),
    new THREE.Vector2(-0.18, 0.66),
    new THREE.Vector2(-0.5, 0.82),
  ]);
  const tail = new THREE.ExtrudeGeometry(tailShape, { depth: 0.05, bevelEnabled: false });
  tail.rotateX(-Math.PI / 2); // shape y -> -z (backwards)
  tail.translate(0, 0.14, -0.98);
  const tailTip = place(new THREE.BoxGeometry(1.0, 0.04, 0.16), 0, 0.12, -1.7);
  const footL = place(new THREE.ConeGeometry(0.06, 0.38, 6), 0.13, -0.32, -0.72, [-Math.PI / 2, 0, 0]);
  const footR = place(new THREE.ConeGeometry(0.06, 0.38, 6), -0.13, -0.32, -0.72, [-Math.PI / 2, 0, 0]);
  const bodyGeo = merge([
    paint(body, WHITE),
    paint(mantle, MANTLE),
    paint(head, WHITE),
    paint(eyeL, BLACK),
    paint(eyeR, BLACK),
    paint(beak, BEAK),
    paint(spot, SPOT),
    paint(tail, WHITE),
    paint(tailTip, BLACK),
    paint(footL, LEG),
    paint(footR, LEG),
  ]);

  // wings: inner (shoulder -> elbow) and outer (elbow -> tip) sections, outer with black primaries
  const inner = merge([
    wingGeometry(
      [
        [0, 0.5],
        [1.5, 0.4],
        [1.55, -0.32],
        [0, -0.55],
      ],
      MANTLE,
    ),
    place(
      wingGeometry(
        [
          [0, 0.5],
          [1.5, 0.4],
          [1.5, 0.3],
          [0, 0.38],
        ],
        WHITE,
      ),
      0,
      0.01,
      0,
    ),
  ]);
  const outer = merge([
    wingGeometry(
      [
        [0, 0.4],
        [1.05, 0.33],
        [1.08, -0.26],
        [0, -0.32],
      ],
      MANTLE,
    ),
    wingGeometry(
      [
        [1.05, 0.33],
        [1.95, 0.06],
        [1.85, -0.1],
        [1.55, -0.16],
        [1.08, -0.26],
      ],
      BLACK,
    ),
    paint(place(new THREE.SphereGeometry(0.06, 6, 4), 1.7, -0.01, 0.02), WHITE),
  ]);

  // crown for the round leader
  const crownParts: Geo[] = [paint(new THREE.CylinderGeometry(0.3, 0.32, 0.2, 14, 1, true), 0xffc107)];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    crownParts.push(paint(place(new THREE.ConeGeometry(0.08, 0.24, 6), Math.cos(a) * 0.3, 0.2, Math.sin(a) * 0.3), 0xffc107));
    crownParts.push(paint(place(new THREE.SphereGeometry(0.045, 6, 4), Math.cos(a) * 0.3, 0.33, Math.sin(a) * 0.3), 0xe53935));
  }

  gullAssets = {
    body: bodyGeo,
    inner,
    outer,
    crown: merge(crownParts),
    material: vertexColored({ roughness: 0.8, side: THREE.DoubleSide }),
    crownMaterial: vertexColored({ roughness: 0.3, metalness: 0.7, emissive: 0x332200 }),
  };
  return gullAssets;
}

export interface GullModel {
  root: THREE.Group;
  body: THREE.Group;
  crown: THREE.Mesh;
  /** mode: 0 cruising, 1 boosted (fast flapping), 2 dashing (wings tucked). */
  animate(time: number, mode: 0 | 1 | 2, climbing: number): void;
}

export function createGull(): GullModel {
  const a = getGullAssets();
  const root = new THREE.Group();
  const body = new THREE.Group();
  const mesh = new THREE.Mesh(a.body, a.material);
  mesh.castShadow = true;
  body.add(mesh);
  const shoulders: THREE.Group[] = [];
  const elbows: THREE.Group[] = [];
  for (const side of [1, -1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(0.3 * side, 0.2, 0.18);
    shoulder.scale.x = side;
    const innerMesh = new THREE.Mesh(a.inner, a.material);
    innerMesh.castShadow = true;
    const elbow = new THREE.Group();
    elbow.position.set(1.5, 0, 0);
    const outerMesh = new THREE.Mesh(a.outer, a.material);
    outerMesh.castShadow = true;
    elbow.add(outerMesh);
    shoulder.add(innerMesh, elbow);
    body.add(shoulder);
    shoulders.push(shoulder);
    elbows.push(elbow);
  }
  const crown = new THREE.Mesh(a.crown, a.crownMaterial);
  crown.position.set(0, 0.72, 0.98);
  crown.visible = false;
  body.add(crown);
  body.scale.setScalar(1.7);
  root.add(body);
  const seed = Math.random() * 10;

  return {
    root,
    body,
    crown,
    animate(time, mode, climbing) {
      const t = time + seed;
      let shoulder: number;
      let elbow: number;
      if (mode === 2) {
        shoulder = 0.15;
        elbow = -1.1;
      } else {
        const freq = mode === 1 ? 15 : climbing > 0.15 ? 10 : 7;
        // glide now and then when not boosted
        const glide = mode === 0 && Math.sin(t * 0.7) > 0.55 && climbing <= 0.15;
        const amp = glide ? 0.06 : 0.62;
        shoulder = Math.sin(t * freq) * amp + (glide ? 0.12 : 0.08);
        elbow = Math.sin(t * freq - 0.9) * amp * 0.75 - (glide ? 0.05 : 0);
      }
      shoulders[0].rotation.z = shoulder;
      shoulders[1].rotation.z = -shoulder;
      elbows[0].rotation.z = elbow;
      elbows[1].rotation.z = elbow;
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Simit
// ---------------------------------------------------------------------------------------------

let simitAssets: { geo: Geo; normal: THREE.MeshStandardMaterial; golden: THREE.MeshStandardMaterial } | null = null;

export function getSimitAssets() {
  if (simitAssets) return simitAssets;
  const sesame = canvasTexture(256, 64, (g) => {
    const grad = g.createLinearGradient(0, 0, 0, 64);
    grad.addColorStop(0, '#8a4a1c');
    grad.addColorStop(0.5, '#c27a3a');
    grad.addColorStop(1, '#8a4a1c');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 64);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = Math.random() < 0.8 ? '#f4e4bc' : '#e9cf96';
      g.beginPath();
      g.ellipse(Math.random() * 256, 8 + Math.random() * 48, 2.2, 1.2, Math.random() * Math.PI, 0, Math.PI * 2);
      g.fill();
    }
  });
  sesame.wrapS = THREE.RepeatWrapping;
  sesame.repeat.set(3, 1);
  simitAssets = {
    geo: new THREE.TorusGeometry(0.42, 0.19, 12, 24),
    normal: new THREE.MeshStandardMaterial({ map: sesame, roughness: 0.75 }),
    golden: new THREE.MeshStandardMaterial({ color: 0xffc93c, metalness: 0.85, roughness: 0.25, emissive: 0x6b4a00 }),
  };
  return simitAssets;
}

// ---------------------------------------------------------------------------------------------
// Ferry
// ---------------------------------------------------------------------------------------------

function hullShape(s = 1): THREE.Shape {
  const sh = new THREE.Shape();
  sh.moveTo(-17 * s, -4 * s);
  sh.lineTo(10 * s, -4 * s);
  sh.quadraticCurveTo(17 * s, -3.4 * s, 18.6 * s, 0);
  sh.quadraticCurveTo(17 * s, 3.4 * s, 10 * s, 4 * s);
  sh.lineTo(-17 * s, 4 * s);
  sh.quadraticCurveTo(-18.7 * s, 0, -17 * s, -4 * s);
  return sh;
}

function railing(points: THREE.Vector3[], height: number, closed: boolean, hex: number): Geo[] {
  const parts: Geo[] = [];
  const top = points.map((p) => new THREE.Vector3(p.x, p.y + height, p.z));
  parts.push(paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(top, closed), top.length * 3, 0.05, 5, closed), hex));
  const mid = points.map((p) => new THREE.Vector3(p.x, p.y + height * 0.5, p.z));
  parts.push(paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(mid, closed), mid.length * 3, 0.03, 4, closed), hex));
  points.forEach((p, i) => {
    if (i % 2) return;
    parts.push(paint(place(new THREE.CylinderGeometry(0.035, 0.035, height, 5), p.x, p.y + height / 2, p.z), hex));
  });
  return parts;
}

function rectPoints(x0: number, x1: number, z: number, y: number, step: number): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  for (let x = x0; x <= x1; x += step) pts.push(new THREE.Vector3(x, y, -z));
  for (let x = x1; x >= x0; x -= step) pts.push(new THREE.Vector3(x, y, z));
  return pts;
}

function lifebuoy(): Geo {
  const g = new THREE.TorusGeometry(0.42, 0.11, 8, 28).toNonIndexed();
  const pos = g.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const red = new THREE.Color(0xd32f2f);
  const white = new THREE.Color(0xffffff);
  for (let i = 0; i < pos.count; i++) {
    const seg = Math.floor(((Math.atan2(pos.getY(i), pos.getX(i)) + Math.PI) / (Math.PI / 2)) % 4);
    const c = seg % 2 ? red : white;
    colors.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

function turkishFlagTexture(): THREE.CanvasTexture {
  return canvasTexture(300, 200, (g) => {
    g.fillStyle = '#e30a17';
    g.fillRect(0, 0, 300, 200);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(100, 100, 50, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#e30a17';
    g.beginPath();
    g.arc(112.5, 100, 40, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 10 : 25;
      const a = Math.PI + (i * Math.PI) / 5;
      g.lineTo(160 + Math.cos(a) * r, 100 + Math.sin(a) * r);
    }
    g.closePath();
    g.fill();
  });
}

export interface FerryModel {
  root: THREE.Group;
  update(time: number, dt: number): void;
  dispose(): void;
}

export function createFerry(name: string): FerryModel {
  const root = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => {
    disposables.push(x);
    return x;
  };

  const WHITE = 0xf7f6f1;
  const HULL = 0x1d2b3c;
  const BOOT = 0xb71c1c;
  const DECK = 0xa47b52;
  const ROOF = 0xd6dadd;
  const RAIL = 0xeeeeee;
  const STEEL = 0x8f9aa3;
  const raked = (geo: Geo, x: number, y: number) => place(geo, 0, 0, 0, [0, 0, 0.09]).translate(x, y, 0);

  const solid: Geo[] = [
    paint(slab(hullShape(0.9), -1.9, -0.7), HULL),
    paint(slab(hullShape(0.98), -0.7, 0.3), HULL),
    paint(slab(hullShape(1.0), 0.3, 0.68), BOOT),
    paint(slab(hullShape(1.01), 0.68, 2.2), WHITE),
    paint(slab(hullShape(1.025), 2.2, 2.36), 0x2f4f6f),
    paint(slab(hullShape(0.985), 2.36, 2.42), DECK),
    // main saloon + roof
    paint(place(new THREE.BoxGeometry(24, 2.6, 6.6), -1.5, 3.72, 0), WHITE),
    paint(place(new THREE.BoxGeometry(25.2, 0.2, 7.5), -1.5, 5.12, 0), ROOF),
    // upper saloon + roof
    paint(place(new THREE.BoxGeometry(15, 2.1, 5.4), -3, 6.27, 0), WHITE),
    paint(place(new THREE.BoxGeometry(16, 0.16, 6.2), -3, 7.4, 0), ROOF),
    // wheelhouse + roof
    paint(place(new THREE.BoxGeometry(4.4, 2.0, 5.6), 7.4, 6.22, 0), WHITE),
    paint(place(new THREE.BoxGeometry(5.0, 0.16, 6.3), 7.4, 7.3, 0), ROOF),
    // raked funnel with bands
    paint(raked(new THREE.CylinderGeometry(0.95, 1.1, 2.6, 20), -2.6, 8.75), 0xf3efe2),
    paint(raked(new THREE.CylinderGeometry(0.98, 0.98, 0.38, 20), -2.5, 9.6), 0xf2c230),
    paint(raked(new THREE.CylinderGeometry(0.96, 0.96, 0.6, 20), -2.45, 10.1), 0x1b1b1b),
    // mast, yard and radar
    paint(place(new THREE.CylinderGeometry(0.07, 0.1, 4.2, 8), 7.4, 9.4, 0), STEEL),
    paint(place(new THREE.BoxGeometry(0.1, 0.1, 2.6), 7.4, 10.6, 0), STEEL),
    paint(place(new THREE.BoxGeometry(1.6, 0.14, 0.32), 7.4, 11.55, 0), 0x333a40),
    // stern flag pole
    paint(place(new THREE.CylinderGeometry(0.05, 0.06, 3.8, 8), -17.6, 4.3, 0), STEEL),
  ];

  // lifeboats with davits on the upper deck
  for (const side of [1, -1]) {
    solid.push(paint(place(new THREE.CapsuleGeometry(0.55, 3.0, 4, 12), -8, 5.75, side * 3.35, [0, 0, Math.PI / 2], [1, 0.62, 1]), 0xf57c00));
    solid.push(paint(place(new THREE.BoxGeometry(3.6, 0.12, 0.9), -8, 6.05, side * 3.35), 0xf5f5f5));
    for (const x of [-9.8, -6.2]) solid.push(paint(place(new THREE.CylinderGeometry(0.06, 0.06, 1.6, 6), x, 6.2, side * 3.05, [side * 0.35, 0, 0]), STEEL));
  }
  // benches on the bow deck
  for (const [x, z] of [
    [12.6, 2.1],
    [12.6, -2.1],
    [14.8, 1.4],
    [14.8, -1.4],
  ]) {
    solid.push(paint(place(new THREE.BoxGeometry(2.0, 0.12, 0.6), x, 2.85, z), 0x7a5230));
    solid.push(paint(place(new THREE.BoxGeometry(2.0, 0.5, 0.1), x, 3.1, z + Math.sign(z) * 0.28), 0x7a5230));
    for (const dx of [-0.8, 0.8]) solid.push(paint(place(new THREE.BoxGeometry(0.08, 0.42, 0.5), x + dx, 2.62, z), 0x333333));
  }
  // lifebuoys on the saloon walls
  for (const x of [-13.4, 10.0]) {
    for (const side of [1, -1]) solid.push(place(lifebuoy(), x, 3.8, side * 3.34));
  }
  // railings: deck edge, saloon roof, upper saloon roof
  const edge = hullShape(0.975)
    .getSpacedPoints(90)
    .map((p) => new THREE.Vector3(p.x, 2.42, -p.y));
  solid.push(...railing(edge, 0.95, true, RAIL));
  solid.push(...railing(rectPoints(-14, 10.9, 3.65, 5.22, 1.3), 0.75, true, RAIL));
  solid.push(...railing(rectPoints(-10.8, 4.8, 3.0, 7.48, 1.2), 0.7, true, RAIL));

  const solidMesh = new THREE.Mesh(keep(merge(solid)), keep(vertexColored({ roughness: 0.55 })));
  solidMesh.castShadow = true;
  solidMesh.receiveShadow = true;

  // glass: saloon windows, wheelhouse windows and hull portholes
  const glass: Geo[] = [];
  for (const side of [1, -1]) {
    for (let x = -12.2; x <= 9.4; x += 1.7) glass.push(paint(place(new THREE.BoxGeometry(1.2, 1.1, 0.06), x, 3.95, side * 3.32), 0x1d3550));
    for (let x = -9.6; x <= 3.8; x += 1.6) glass.push(paint(place(new THREE.BoxGeometry(1.1, 0.95, 0.06), x, 6.4, side * 2.72), 0x1d3550));
    glass.push(paint(place(new THREE.BoxGeometry(2.8, 0.9, 0.06), 7.4, 6.5, side * 2.82), 0x1d3550));
    for (let x = -14; x <= 9.6; x += 2.4) {
      glass.push(paint(place(new THREE.CylinderGeometry(0.24, 0.24, 0.06, 14), x, 1.45, side * 4.05, [Math.PI / 2, 0, 0]), 0x0f1f2e));
    }
  }
  glass.push(paint(place(new THREE.BoxGeometry(0.06, 0.95, 4.8), 9.62, 6.5, 0), 0x1d3550));
  glass.push(paint(place(new THREE.BoxGeometry(0.06, 1.0, 6.0), 10.72, 3.95, 0), 0x1d3550));
  const glassMesh = new THREE.Mesh(keep(merge(glass)), keep(vertexColored({ roughness: 0.08, metalness: 0.6, emissive: 0x0a1a2a })));

  // name boards on both sides of the bow
  const nameTex = keep(
    canvasTexture(512, 96, (g) => {
      g.fillStyle = '#1d2b3c';
      g.font = 'bold 72px Georgia, serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(name.toLocaleUpperCase('tr-TR'), 256, 52);
    }),
  );
  const nameMat = keep(new THREE.MeshBasicMaterial({ map: nameTex, transparent: true }));
  const nameGeo = keep(new THREE.PlaneGeometry(5, 0.95));
  const boat = new THREE.Group();
  for (const side of [1, -1]) {
    const plate = new THREE.Mesh(nameGeo, nameMat);
    plate.position.set(12.6, 1.5, side * 4.06);
    if (side < 0) plate.rotation.y = Math.PI;
    boat.add(plate);
  }

  // waving Turkish flag at the stern (flies backwards, so the hoist is at +x)
  const flagGeo = keep(new THREE.PlaneGeometry(2.4, 1.6, 14, 6));
  flagGeo.scale(-1, 1, 1);
  const flagBase = Float32Array.from(flagGeo.attributes.position.array as Float32Array);
  const flag = new THREE.Mesh(flagGeo, keep(new THREE.MeshStandardMaterial({ map: keep(turkishFlagTexture()), side: THREE.DoubleSide, roughness: 0.9 })));
  flag.position.set(-17.6 - 1.2, 5.4, 0);
  flag.castShadow = true;

  // waterline foam and a scrolling wake behind the stern
  const foamTex = keep(
    canvasTexture(512, 128, (g) => {
      g.clearRect(0, 0, 512, 128);
      for (let i = 0; i < 160; i++) {
        const x = Math.random() * 512;
        const y = Math.random() * 128;
        g.strokeStyle = `rgba(255,255,255,${0.25 + Math.random() * 0.5})`;
        g.lineWidth = 1 + Math.random() * 3;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + 20 + Math.random() * 60, y + (Math.random() - 0.5) * 8);
        g.stroke();
      }
    }),
  );
  foamTex.wrapS = THREE.RepeatWrapping;
  foamTex.wrapT = THREE.RepeatWrapping;
  const wakeGeo = keep(new THREE.PlaneGeometry(70, 1, 24, 1));
  wakeGeo.rotateX(-Math.PI / 2);
  {
    const p = wakeGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const along = (p.getX(i) + 35) / 70; // 0 at the far end, 1 at the stern
      p.setZ(i, p.getZ(i) * (22 - along * 15));
    }
  }
  const wake = new THREE.Mesh(wakeGeo, keep(new THREE.MeshBasicMaterial({ map: foamTex, transparent: true, opacity: 0.55, depthWrite: false })));
  wake.position.set(-53, 0.08, 0);
  const ring = new THREE.Mesh(keep(new THREE.ShapeGeometry(hullShape(1.07), 14)), keep(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false })));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;

  boat.add(solidMesh, glassMesh, flag);
  root.add(boat, wake, ring);

  return {
    root,
    update(time, dt) {
      boat.position.y = Math.sin(time * 0.9) * 0.14;
      boat.rotation.x = Math.sin(time * 0.7) * 0.012;
      boat.rotation.z = Math.sin(time * 0.5) * 0.008;
      foamTex.offset.x -= dt * 0.00012;
      const p = flagGeo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const dist = (1.2 - flagBase[i * 3]) / 2.4; // 0 at the pole, 1 at the fly end (geometry is mirrored)
        p.setZ(i, Math.sin(time * 7 + dist * 5) * 0.22 * dist);
      }
      p.needsUpdate = true;
      flagGeo.computeVertexNormals();
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Simitçi (the vendor on the saloon roof who throws the simits)
// ---------------------------------------------------------------------------------------------

export interface SimitciModel {
  root: THREE.Group;
  throwArm(): void;
  update(time: number): void;
  dispose(): void;
}

export function createSimitci(): SimitciModel {
  const SKIN = 0xd9a77c;
  const SHIRT = 0xf2f2ee;
  const VEST = 0x7b2d26;
  const TROUSER = 0x2d3a4a;
  const DARK = 0x2a211c;
  const parts: Geo[] = [
    paint(place(new THREE.CapsuleGeometry(0.17, 0.9, 4, 10), 0.2, 0.68, 0), TROUSER),
    paint(place(new THREE.CapsuleGeometry(0.17, 0.9, 4, 10), -0.2, 0.68, 0), TROUSER),
    paint(place(new THREE.BoxGeometry(0.26, 0.14, 0.44), 0.2, 0.07, 0.07), 0x111111),
    paint(place(new THREE.BoxGeometry(0.26, 0.14, 0.44), -0.2, 0.07, 0.07), 0x111111),
    paint(place(new THREE.CapsuleGeometry(0.37, 0.7, 4, 14), 0, 1.68, 0), SHIRT),
    paint(place(new THREE.CapsuleGeometry(0.39, 0.5, 4, 14), 0, 1.72, -0.02, [0, 0, 0], [1, 1, 0.92]), VEST),
    paint(place(new THREE.BoxGeometry(0.2, 0.7, 0.05), 0, 1.72, 0.37), SHIRT),
    paint(place(new THREE.CylinderGeometry(0.4, 0.4, 0.1, 14), 0, 1.22, 0), DARK),
    paint(place(new THREE.CylinderGeometry(0.11, 0.12, 0.2, 10), 0, 2.2, 0), SKIN),
    paint(place(new THREE.SphereGeometry(0.3, 16, 12), 0, 2.48, 0), SKIN),
    paint(place(new THREE.SphereGeometry(0.06, 6, 4), 0, 2.46, 0.3), SKIN),
    paint(place(new THREE.SphereGeometry(0.04, 6, 4), 0.11, 2.55, 0.26), 0x111111),
    paint(place(new THREE.SphereGeometry(0.04, 6, 4), -0.11, 2.55, 0.26), 0x111111),
    paint(place(new THREE.CapsuleGeometry(0.035, 0.2, 2, 6), 0, 2.38, 0.28, [0, 0, Math.PI / 2]), DARK),
    paint(place(new THREE.CylinderGeometry(0.31, 0.32, 0.12, 16), 0, 2.72, -0.02), 0x4a4f55),
    paint(place(new THREE.BoxGeometry(0.42, 0.04, 0.22), 0, 2.67, 0.3), 0x4a4f55),
  ];
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => {
    disposables.push(x);
    return x;
  };
  const material = keep(vertexColored({ roughness: 0.8 }));
  const root = new THREE.Group();
  const body = new THREE.Mesh(keep(merge(parts)), material);
  body.castShadow = true;
  root.add(body);

  // arms raised to hold the tray above the head
  const armGeo = keep(
    merge([
      paint(place(new THREE.CapsuleGeometry(0.1, 0.42, 4, 8), 0, -0.3, 0), SHIRT),
      paint(place(new THREE.CapsuleGeometry(0.085, 0.38, 4, 8), 0, -0.82, 0), SKIN),
      paint(place(new THREE.SphereGeometry(0.1, 8, 6), 0, -1.08, 0), SKIN),
    ]),
  );
  const arms = [1, -1].map((side) => {
    const g = new THREE.Group();
    g.position.set(0.44 * side, 2.08, 0);
    g.rotation.z = side * 2.75;
    const m = new THREE.Mesh(armGeo, material);
    m.castShadow = true;
    g.add(m);
    root.add(g);
    return g;
  });

  // tray with stacked simits
  const tray = new THREE.Group();
  tray.position.set(0, 3.08, 0);
  const s = getSimitAssets();
  tray.add(new THREE.Mesh(keep(new THREE.CylinderGeometry(0.9, 0.82, 0.08, 24)), keep(new THREE.MeshStandardMaterial({ color: 0x7a4b25, roughness: 0.6 }))));
  for (let i = 0; i < 8; i++) {
    const m = new THREE.Mesh(s.geo, s.normal);
    const a = (i / 7) * Math.PI * 2;
    if (i < 7) m.position.set(Math.cos(a) * 0.55, 0.1, Math.sin(a) * 0.55);
    else m.position.set(0, 0.22, 0);
    m.rotation.x = Math.PI / 2;
    m.scale.setScalar(0.55);
    m.castShadow = true;
    tray.add(m);
  }
  root.add(tray);

  let throwStart = -1e9;
  return {
    root,
    throwArm() {
      throwStart = performance.now();
    },
    update(time) {
      const k = (performance.now() - throwStart) / 450;
      const swing = k >= 0 && k <= 1 ? Math.sin(k * Math.PI) : 0;
      arms[0].rotation.x = -swing * 1.3;
      tray.rotation.z = swing * 0.25;
      tray.position.y = 3.08 + Math.sin(time * 2) * 0.03;
      root.rotation.y = Math.sin(time * 0.4) * 0.2;
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Environment: sky, water, bridge, shores with houses and mosques, islet tower, clouds, boats
// ---------------------------------------------------------------------------------------------

export const SUN_DIR = new THREE.Vector3(-0.45, 0.55, 0.7).normalize();

export function createSky(): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x2c7bd6) },
      horizon: { value: new THREE.Color(0xf3dcc0) },
      bottom: { value: new THREE.Color(0x8fbad4) },
      sunDir: { value: SUN_DIR },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; uniform vec3 sunDir;
      varying vec3 vDir;
      void main() {
        float h = vDir.y;
        vec3 c = h > 0.0 ? mix(horizon, top, pow(smoothstep(0.0, 0.55, h), 0.7)) : mix(horizon, bottom, smoothstep(0.0, -0.15, h));
        float sun = max(dot(normalize(vDir), sunDir), 0.0);
        c += vec3(1.0, 0.85, 0.6) * (pow(sun, 900.0) * 3.0 + pow(sun, 12.0) * 0.25);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(1800, 32, 16), mat);
}

/** Bosphorus water: analytic sine waves displace the vertices and give exact normals for sun glints. */
export function createWater(): { mesh: THREE.Mesh; update(time: number): void } {
  const geo = new THREE.PlaneGeometry(2600, 2600, 220, 220);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({ color: 0x1a6b8f, roughness: 0.16, metalness: 0.1 });
  const uTime = { value: 0 };
  const waves = [
    [1.0, 0.25, 0.09, 0.32, 0.9],
    [-0.4, 1.0, 0.13, 0.2, 1.3],
    [0.7, -0.7, 0.21, 0.11, 1.9],
    [0.2, 0.9, 0.34, 0.06, 2.6],
  ]
    .map(([dx, dz, k, a, w]) => {
      const len = Math.hypot(dx, dz);
      const d = `vec2(${(dx / len).toFixed(4)}, ${(dz / len).toFixed(4)})`;
      return `ph = dot(${d}, p) * ${k.toFixed(3)} + uTime * ${w.toFixed(2)};
        r.x += ${a.toFixed(3)} * sin(ph);
        r.yz += ${(a * k).toFixed(5)} * ${d} * cos(ph);`;
    })
    .join('\n');
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        vec3 waveH(vec2 p) { vec3 r = vec3(0.0); float ph; ${waves} return r; }`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `vec3 wv = waveH(position.xz);
        vec3 objectNormal = normalize(vec3(-wv.y, 1.0, -wv.z));
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3(tangent.xyz);
        #endif`,
      )
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position); transformed.y += wv.x;');
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return {
    mesh,
    update(time) {
      uTime.value = time;
    },
  };
}

export function createBridge(): THREE.Mesh {
  const C = 0xd9dee2;
  const parts: Geo[] = [paint(place(new THREE.BoxGeometry(540, 2.4, 26), 0, 34, 0), 0xc9ced2)];
  for (const tx of [-110, 110]) {
    for (const z of [-12, 12]) parts.push(paint(place(new THREE.BoxGeometry(3.2, 84, 3.2), tx, 42, z), C));
    for (const y of [30, 60, 82]) parts.push(paint(place(new THREE.BoxGeometry(3, 2.6, 27), tx, y, 0), C));
  }
  const cableY = (x: number) => {
    const ax = Math.abs(x);
    if (ax <= 110) return 40 + 42 * (ax / 110) ** 2;
    return 34 + 48 * ((270 - ax) / 160) ** 1.6;
  };
  for (const z of [-12, 12]) {
    const pts: THREE.Vector3[] = [];
    for (let x = -270; x <= 270; x += 6) pts.push(new THREE.Vector3(x, cableY(x), z));
    parts.push(paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 180, 0.7, 6), C));
    for (let x = -260; x <= 260; x += 9) {
      const h = cableY(x) - 35.2;
      if (h > 1) parts.push(paint(place(new THREE.BoxGeometry(0.18, h, 0.18), x, 35.2 + h / 2, z), C));
    }
  }
  const mesh = new THREE.Mesh(merge(parts), vertexColored({ roughness: 0.5, metalness: 0.2 }));
  const lights = new THREE.Mesh(
    merge([-110, 110].flatMap((x) => [-12, 12].map((z) => paint(place(new THREE.SphereGeometry(0.9, 8, 6), x, 85, z), 0xff2a2a)))),
    new THREE.MeshBasicMaterial({ vertexColors: true }),
  );
  mesh.add(lights);
  return mesh;
}

function mosque(): Geo[] {
  const STONE = 0xe7dfd0;
  const LEAD = 0x8c959b;
  const GOLD = 0xd4a017;
  const parts: Geo[] = [
    paint(place(new THREE.BoxGeometry(18, 9, 18), 0, 4.5, 0), STONE),
    paint(place(new THREE.CylinderGeometry(5.6, 5.8, 3.4, 20), 0, 10.7, 0), STONE),
    paint(place(new THREE.SphereGeometry(6, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), 0, 12.4, 0), LEAD),
    paint(place(new THREE.CylinderGeometry(0.15, 0.15, 2.4, 6), 0, 19.4, 0), GOLD),
    paint(place(new THREE.SphereGeometry(0.4, 8, 6), 0, 20.2, 0), GOLD),
  ];
  // half domes on the four sides and small domes on the corners
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    parts.push(paint(place(new THREE.SphereGeometry(4, 16, 8, a - Math.PI / 2, Math.PI, 0, Math.PI / 2), Math.cos(a) * 5.5, 9, Math.sin(a) * 5.5), LEAD));
    const ca = a + Math.PI / 4;
    parts.push(paint(place(new THREE.CylinderGeometry(1.8, 1.8, 1.2, 12), Math.cos(ca) * 10, 9.6, Math.sin(ca) * 10), STONE));
    parts.push(paint(place(new THREE.SphereGeometry(1.8, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), Math.cos(ca) * 10, 10.2, Math.sin(ca) * 10), LEAD));
  }
  // four minarets with two balconies each
  for (const [x, z] of [
    [-12, -12],
    [12, -12],
    [-12, 12],
    [12, 12],
  ]) {
    parts.push(paint(place(new THREE.CylinderGeometry(0.75, 0.9, 30, 12), x, 15, z), STONE));
    for (const y of [19, 25]) {
      parts.push(paint(place(new THREE.CylinderGeometry(1.25, 1.1, 0.5, 14), x, y, z), STONE));
      parts.push(paint(place(new THREE.CylinderGeometry(1.25, 1.25, 0.6, 14, 1, true), x, y + 0.55, z), 0xd8cfbf));
    }
    parts.push(paint(place(new THREE.ConeGeometry(0.9, 6, 12), x, 33, z), LEAD));
    parts.push(paint(place(new THREE.CylinderGeometry(0.08, 0.08, 1.6, 6), x, 36.6, z), GOLD));
  }
  return parts;
}

/** Shores on both sides of the strait: hills, hundreds of houses, two mosques and a stone tower. */
export function createShores(): THREE.Group {
  const group = new THREE.Group();
  const hills: [number, number, number, number, number, number][] = [
    // cx, cz, rx, ry, rz, colour
    [-420, -300, 220, 70, 90, 0x5f7f56],
    [-200, -290, 170, 48, 80, 0x6d8a5e],
    [-560, -340, 160, 90, 90, 0x56744f],
    [260, -360, 200, 62, 90, 0x6a865b],
    [470, -330, 190, 80, 90, 0x5d7a53],
    [-30, -360, 120, 30, 60, 0x748f66],
  ];
  const hillParts = hills.map(([x, z, rx, ry, rz, c]) =>
    paint(place(new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), x, -1, z, [0, 0, 0], [rx, ry, rz]), c),
  );
  group.add(new THREE.Mesh(merge(hillParts), vertexColored({ roughness: 1, flatShading: true })));

  const surface = (x: number, z: number) => {
    let y = -Infinity;
    for (const [cx, cz, rx, ry, rz] of hills) {
      const d = 1 - ((x - cx) / rx) ** 2 - ((z - cz) / rz) ** 2;
      if (d > 0) y = Math.max(y, -1 + ry * Math.sqrt(d));
    }
    return y;
  };

  // houses (instanced) on the camera-facing slopes
  const HOUSE = [0xf2e6d0, 0xe8c9a0, 0xd9b38c, 0xf0d9b5, 0xc9d6df, 0xe6b8a2, 0xffffff, 0xf4d03f];
  const count = 520;
  const houses = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.9 }), count);
  const roofs = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.78, 0.6, 4).rotateY(Math.PI / 4),
    new THREE.MeshStandardMaterial({ color: 0xb5523b, roughness: 0.8 }),
    count,
  );
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const color = new THREE.Color();
  let placed = 0;
  let tries = 0;
  while (placed < count && tries++ < count * 20) {
    const [cx, cz, rx, , rz] = hills[Math.floor(Math.random() * hills.length)];
    const x = cx + (Math.random() * 2 - 1) * rx * 0.85;
    const z = cz + Math.random() * rz * 0.85;
    const y = surface(x, z);
    if (!Number.isFinite(y) || y < 1) continue;
    const w = 4 + Math.random() * 4;
    const h = 4 + Math.random() * 7;
    const d = 4 + Math.random() * 4;
    q.setFromAxisAngle(up, (Math.random() - 0.5) * 0.5);
    m.compose(new THREE.Vector3(x, y + h / 2 - 1, z), q, new THREE.Vector3(w, h, d));
    houses.setMatrixAt(placed, m);
    houses.setColorAt(placed, color.setHex(HOUSE[placed % HOUSE.length]));
    m.compose(new THREE.Vector3(x, y + h - 1 + 1.4, z), q, new THREE.Vector3(w, 4.5, d));
    roofs.setMatrixAt(placed, m);
    placed++;
  }
  houses.count = placed;
  roofs.count = placed;
  group.add(houses, roofs);

  const landmarks: Geo[] = [];
  const addAt = (parts: Geo[], x: number, z: number, scale: number) => {
    const y = surface(x, z);
    for (const p of parts) landmarks.push(place(p, 0, 0, 0, [0, 0, 0], [scale, scale, scale]).translate(x, y - 1, z));
  };
  addAt(mosque(), -300, -265, 1.6);
  addAt(mosque(), -110, -255, 1.25);
  addAt(
    [
      paint(place(new THREE.CylinderGeometry(4, 4.6, 30, 16), 0, 15, 0), 0xcbbfa8),
      paint(place(new THREE.CylinderGeometry(4.08, 4.08, 2.4, 16), 0, 27, 0), 0x3b3a36),
      paint(place(new THREE.ConeGeometry(4.6, 9, 16), 0, 32.6, 0), 0x7f878c),
    ],
    -470,
    -270,
    1.3,
  );
  group.add(new THREE.Mesh(merge(landmarks), vertexColored({ roughness: 0.7 })));
  return group;
}

/** Small tower on a rocky islet in the strait. */
export function createIsletTower(): THREE.Mesh {
  const parts: Geo[] = [
    paint(place(new THREE.IcosahedronGeometry(1, 1), 0, -0.5, 0, [0, 0, 0], [9, 2.6, 7]), 0x7d7468),
    paint(place(new THREE.CylinderGeometry(7.5, 8, 1.2, 16), 0, 1.3, 0), 0xd9d2c3),
    paint(place(new THREE.BoxGeometry(6, 3.2, 5), -3.5, 3.4, 0), 0xefe8da),
    paint(place(new THREE.BoxGeometry(6.4, 0.3, 5.4), -3.5, 5.1, 0), 0x8c959b),
    paint(place(new THREE.CylinderGeometry(2.2, 2.4, 10, 8), 1.5, 6.9, 0), 0xefe8da),
    paint(place(new THREE.CylinderGeometry(2.25, 2.25, 0.8, 8), 1.5, 9.5, 0), 0x3b4a58),
    paint(place(new THREE.CylinderGeometry(1.4, 1.4, 2.2, 8), 1.5, 13, 0), 0x9fd3e6),
    paint(place(new THREE.ConeGeometry(1.7, 3.2, 8), 1.5, 15.7, 0), 0x7f878c),
    paint(place(new THREE.CylinderGeometry(0.06, 0.06, 2, 6), 1.5, 18, 0), 0xdddddd),
    paint(place(new THREE.BoxGeometry(1.1, 0.7, 0.04), 2.05, 18.6, 0), 0xe30a17),
  ];
  const mesh = new THREE.Mesh(merge(parts), vertexColored({ roughness: 0.75, flatShading: true }));
  mesh.castShadow = true;
  return mesh;
}

export function createClouds(): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: 0x4a4a4a, flatShading: true });
  for (let i = 0; i < 9; i++) {
    const parts: Geo[] = [];
    const n = 5 + Math.floor(Math.random() * 4);
    for (let j = 0; j < n; j++) {
      const r = 10 + Math.random() * 14;
      parts.push(paint(place(new THREE.IcosahedronGeometry(r, 1), (j - n / 2) * 14 + Math.random() * 8, Math.random() * 6, Math.random() * 10, [0, 0, 0], [1.3, 0.6, 1]), 0xffffff));
    }
    const cloud = new THREE.Mesh(merge(parts), mat);
    cloud.position.set(-700 + Math.random() * 1400, 140 + Math.random() * 90, -520 - Math.random() * 300);
    group.add(cloud);
  }
  return group;
}

/** A small passenger boat for the background traffic. */
export function createBoat(hull: number): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(-5, -1.6);
  shape.lineTo(3, -1.6);
  shape.quadraticCurveTo(6, -0.8, 6.5, 0);
  shape.quadraticCurveTo(6, 0.8, 3, 1.6);
  shape.lineTo(-5, 1.6);
  shape.lineTo(-5, -1.6);
  const parts: Geo[] = [
    paint(slab(shape, -0.6, 1.2), hull),
    paint(place(new THREE.BoxGeometry(5, 1.6, 2.4), -0.5, 2, 0), 0xffffff),
    paint(place(new THREE.BoxGeometry(5.4, 0.15, 2.8), -0.5, 2.85, 0), 0xd0d4d8),
    paint(place(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6), 1.5, 4.1, 0), 0x888888),
  ];
  for (let x = -2.6; x <= 1.6; x += 1.05) {
    for (const z of [1.21, -1.21]) parts.push(paint(place(new THREE.BoxGeometry(0.7, 0.6, 0.04), x, 2.15, z), 0x1d3550));
  }
  return new THREE.Mesh(merge(parts), vertexColored({ roughness: 0.5 }));
}

/** Splash ring + droplets where a simit hits the water; `update(k)` with k going 0 -> 1. */
export function createSplash(): { root: THREE.Group; update(k: number): void; dispose(): void } {
  const root = new THREE.Group();
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.62, 24), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.12;
  root.add(ring);
  const dropMat = new THREE.MeshBasicMaterial({ color: 0xe8f6ff, transparent: true, opacity: 0.9 });
  const dropGeo = new THREE.SphereGeometry(0.12, 6, 4);
  const drops = Array.from({ length: 7 }, (_, i) => {
    const d = new THREE.Mesh(dropGeo, dropMat);
    const a = (i / 7) * Math.PI * 2;
    d.userData.v = new THREE.Vector3(Math.cos(a) * 2.2, 4 + Math.random() * 2, Math.sin(a) * 2.2);
    root.add(d);
    return d;
  });
  return {
    root,
    update(k) {
      ring.scale.setScalar(1 + k * 6);
      ringMat.opacity = 0.8 * (1 - k);
      const t = k * 0.9;
      for (const d of drops) {
        const v = d.userData.v as THREE.Vector3;
        d.position.set(v.x * t, Math.max(0, v.y * t - 6 * t * t), v.z * t);
      }
      dropMat.opacity = 0.9 * (1 - k);
    },
    dispose() {
      ring.geometry.dispose();
      ringMat.dispose();
      dropGeo.dispose();
      dropMat.dispose();
    },
  };
}
