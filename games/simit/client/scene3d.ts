import * as THREE from 'three';
import type { LiveUser } from '@canli/core';
import type { OverlayShell } from '@canli/core/client';
import { createLabelCache } from '../../shared/labels3d';
import { WORLD, type SimitViewState } from '../server/engine';
import {
  createBoat,
  createBridge,
  createClouds,
  createFerry,
  createGull,
  createIsletTower,
  createShores,
  createSimitci,
  createSky,
  createSplash,
  createWater,
  getSimitAssets,
  SUN_DIR,
  type GullModel,
} from './models';

const BASE_CAM = new THREE.Vector3(4, 14, 56);
const BASE_LOOK = new THREE.Vector3(-1, 12.5, -2);
const FUNNEL_TOP = new THREE.Vector3(-2.45, 10.6, 0);
const SIMITCI_SPOT = new THREE.Vector3(-10, 5.22, 0);
const NPC: LiveUser = { userId: 'npc:simitci', uniqueId: 'simitci', nickname: 'Simitçi Amca', avatarUrl: '' };

type Label = ReturnType<ReturnType<typeof createLabelCache>['sprite']>;

interface GullEntry {
  model: GullModel;
  label: Label;
  target: THREE.Vector3;
  vel: THREE.Vector3;
  display: THREE.Vector3;
  heading: THREE.Vector3;
  snapAt: number;
  mode: 0 | 1 | 2;
  leavingSince: number;
}

interface SimitEntry {
  mesh: THREE.Mesh;
  p: THREE.Vector3;
  v: THREE.Vector3;
  snapAt: number;
  spin: THREE.Vector3;
  caught?: { gull: string; at: number; from: THREE.Vector3 };
}

interface Transient {
  obj: THREE.Object3D;
  start: number;
  life: number;
  update(k: number): void;
  dispose(): void;
}

export interface SimitScene {
  canvas: HTMLCanvasElement;
  sync(view: SimitViewState): void;
  fx(name: string, payload: unknown): void;
  render(now: number, dt: number): void;
  dispose(): void;
}

function popupTexture(text: string, color: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.font = 'bold 96px Arial';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 12;
  g.strokeStyle = 'rgba(0,0,0,0.75)';
  g.strokeText(text, 128, 68);
  g.fillStyle = color;
  g.fillText(text, 128, 68);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * The Bosphorus scene: ferry with the simitçi, gulls (one per viewer, with name tags), flying simits,
 * water, shores, bridge and sky. Positions come from server snapshots (10 Hz) and are extrapolated
 * and smoothed every frame.
 */
export function createSimitScene(shell: OverlayShell, width: number, height: number, offsetX: number): SimitScene {
  const renderer = new THREE.WebGLRenderer({ antialias: shell.quality === 'high', powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.shadowMap.enabled = shell.quality === 'high';
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xe9d9c6, 220, 1100);
  const sky = createSky();
  scene.add(sky);

  // image-based lighting from the sky so water, glass and the golden simits reflect it
  const pmrem = new THREE.PMREMGenerator(renderer);
  const skyScene = new THREE.Scene();
  skyScene.add(new THREE.Mesh(sky.geometry, sky.material));
  const envRT = pmrem.fromScene(skyScene, 0.02);
  scene.environment = envRT.texture;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(50, (width + offsetX) / height, 0.5, 4000);
  camera.setViewOffset(width + offsetX, height, offsetX, 0, width, height);
  camera.position.copy(BASE_CAM);
  const look = BASE_LOOK.clone();

  scene.add(new THREE.HemisphereLight(0xcfe6ff, 0x2a4a5a, 0.7));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
  sun.position.copy(SUN_DIR).multiplyScalar(160).add(new THREE.Vector3(0, 8, 0));
  sun.target.position.set(0, 8, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 45, bottom: -45, near: 40, far: 320 });
  sun.shadow.bias = -0.0005;
  scene.add(sun, sun.target);

  const water = createWater();
  const ferry = createFerry('Boğaziçi');
  const simitci = createSimitci();
  simitci.root.position.copy(SIMITCI_SPOT);
  ferry.root.add(simitci.root);
  const shores = createShores();
  const bridge = createBridge();
  bridge.position.set(40, 0, -470);
  const islet = createIsletTower();
  islet.position.set(110, 0, -150);
  islet.scale.setScalar(1.3);
  const clouds = createClouds();
  const boats = [0x1d2b3c, 0x8e2b1f, 0x1f5f3a].map((hull, i) => {
    const b = createBoat(hull);
    const dir = i % 2 ? -1 : 1;
    b.rotation.y = dir > 0 ? 0 : Math.PI;
    b.position.set(-200 + i * 150, 0, -70 - i * 38);
    b.userData = { dir, speed: 3 + i * 1.5 };
    return b;
  });
  scene.add(water.mesh, ferry.root, shores, bridge, islet, clouds, ...boats);

  const labels = createLabelCache(shell, 200);
  const simitciLabel = labels.sprite(11);
  scene.add(simitciLabel.sprite);
  simitciLabel.show(NPC);

  const gulls = new Map<string, GullEntry>();
  const simits = new Map<number, SimitEntry>();
  const transients: Transient[] = [];
  const simitAssets = getSimitAssets();
  const popups = { one: popupTexture('+1', '#ffffff'), gold: popupTexture('+5', '#ffd54f') };
  const smokeGeo = new THREE.IcosahedronGeometry(1, 1);
  let lastSmoke = 0;
  let lastNow = performance.now();

  function addTransient(obj: THREE.Object3D, life: number, update: (k: number) => void, dispose: () => void) {
    scene.add(obj);
    transients.push({ obj, start: lastNow, life, update, dispose });
  }

  function newGull(id: string, user: LiveUser, p: [number, number, number]): GullEntry {
    const model = createGull();
    const label = labels.sprite(7.5);
    label.show(user);
    // fly in from the side of the screen
    const side = Math.random() < 0.5 ? -1 : 1;
    const display = new THREE.Vector3(side * 55, p[1] + 6, p[2]);
    model.root.position.copy(display);
    scene.add(model.root, label.sprite);
    const e: GullEntry = {
      model,
      label,
      target: new THREE.Vector3(...p),
      vel: new THREE.Vector3(),
      display,
      heading: new THREE.Vector3(-side, 0, 0),
      snapAt: lastNow,
      mode: 0,
      leavingSince: 0,
    };
    gulls.set(id, e);
    return e;
  }

  function leave(e: GullEntry, now: number) {
    if (e.leavingSince) return;
    e.leavingSince = now;
    e.target.set(e.display.x + Math.sign(e.display.x || 1) * 90, e.display.y + 30, e.display.z);
  }

  function removeGull(id: string) {
    const e = gulls.get(id);
    if (!e) return;
    scene.remove(e.model.root, e.label.sprite);
    e.label.dispose();
    gulls.delete(id);
  }

  function removeSimit(id: number) {
    const e = simits.get(id);
    if (!e) return;
    scene.remove(e.mesh);
    simits.delete(id);
  }

  function splash(p: [number, number, number]) {
    const s = createSplash();
    s.root.position.set(p[0], 0, p[2]);
    addTransient(s.root, 900, s.update, s.dispose);
  }

  function popup(at: THREE.Vector3, golden: boolean) {
    const mat = new THREE.SpriteMaterial({ map: golden ? popups.gold : popups.one, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.renderOrder = 11;
    sprite.scale.set(3.2, 1.6, 1);
    const start = at.clone();
    addTransient(
      sprite,
      1000,
      (k) => {
        sprite.position.set(start.x, start.y + 1.5 + k * 3, start.z);
        mat.opacity = 1 - k * k;
      },
      () => mat.dispose(),
    );
  }

  function smokePuff(big = false) {
    const mat = new THREE.MeshStandardMaterial({ color: 0xcfd3d6, roughness: 1, transparent: true, opacity: 0.55, depthWrite: false });
    const puff = new THREE.Mesh(smokeGeo, mat);
    const start = FUNNEL_TOP.clone();
    const drift = new THREE.Vector3(-3 - Math.random() * 2, 4 + Math.random() * 2, (Math.random() - 0.5) * 2);
    addTransient(
      puff,
      big ? 5000 : 3800,
      (k) => {
        puff.position.copy(start).addScaledVector(drift, k * 3);
        puff.scale.setScalar((big ? 1.4 : 0.8) + k * (big ? 5 : 3));
        mat.opacity = 0.55 * (1 - k);
      },
      () => mat.dispose(),
    );
  }

  return {
    canvas: renderer.domElement,

    sync(view) {
      const now = performance.now();
      const seen = new Set<string>();
      for (const g of view.gulls) {
        seen.add(g.id);
        const e = gulls.get(g.id) ?? newGull(g.id, g.user, g.p);
        if (e.leavingSince) continue;
        e.target.set(...g.p);
        e.vel.set(...g.v);
        e.snapAt = now;
        e.mode = g.m;
        e.label.show(g.user);
        e.model.crown.visible = view.leaderId === g.id;
      }
      for (const [id, e] of gulls) if (!seen.has(id)) leave(e, now);

      const live = new Set<number>();
      for (const m of view.simits) {
        live.add(m.id);
        let e = simits.get(m.id);
        if (!e) {
          const mesh = new THREE.Mesh(simitAssets.geo, m.g ? simitAssets.golden : simitAssets.normal);
          mesh.castShadow = true;
          mesh.position.set(...m.p);
          mesh.scale.setScalar(m.g ? 1.35 : 1.15);
          scene.add(mesh);
          e = {
            mesh,
            p: new THREE.Vector3(),
            v: new THREE.Vector3(),
            snapAt: now,
            spin: new THREE.Vector3(Math.random() * 4, Math.random() * 6, Math.random() * 3),
          };
          simits.set(m.id, e);
          simitci.throwArm();
        }
        if (e.caught) continue;
        e.p.set(...m.p);
        e.v.set(...m.v);
        e.snapAt = now;
      }
      for (const [id, e] of simits) if (!live.has(id) && !e.caught) removeSimit(id);

      simitciLabel.show(view.generous?.user ?? NPC);
    },

    fx(name, payload) {
      const p = (payload ?? {}) as { id?: number | string; gull?: string; golden?: boolean; p?: [number, number, number] };
      switch (name) {
        case 'catch': {
          const e = simits.get(p.id as number);
          const gull = gulls.get(p.gull ?? '');
          if (e && gull) {
            e.caught = { gull: p.gull!, at: performance.now(), from: e.mesh.position.clone() };
            popup(gull.display, !!p.golden);
          }
          break;
        }
        case 'splash':
          if (p.p) splash(p.p);
          removeSimit(p.id as number);
          break;
        case 'leave': {
          const e = gulls.get(String(p.id));
          if (e) leave(e, performance.now());
          break;
        }
        case 'round_start':
        case 'round_end':
          for (let i = 0; i < 4; i++) setTimeout(() => smokePuff(true), i * 180);
          break;
        case 'throw':
          simitci.throwArm();
          break;
      }
    },

    render(now, dt) {
      // follow the overlay's pixel ratio so a large/HiDPI source stays sharp
      const pr = shell.pixelRatio();
      if (pr !== renderer.getPixelRatio()) renderer.setPixelRatio(pr);
      lastNow = now;
      const time = now / 1000;
      water.update(time);
      ferry.update(time, dt);
      simitci.update(time);
      clouds.children.forEach((c, i) => {
        c.position.x += dt * 0.004 * (1 + (i % 3) * 0.3);
        if (c.position.x > 800) c.position.x = -800;
      });
      for (const b of boats) {
        b.position.x += (dt / 1000) * b.userData.speed * b.userData.dir;
        if (b.position.x > 320) b.position.x = -320;
        if (b.position.x < -320) b.position.x = 320;
        b.position.y = Math.sin(time + b.position.z) * 0.15;
      }
      if (now - lastSmoke > 450) {
        lastSmoke = now;
        smokePuff();
      }

      // gulls: extrapolate from the last snapshot, smooth, face the flight direction
      const smooth = 1 - Math.exp(-dt / 90);
      for (const [id, e] of gulls) {
        if (e.leavingSince) {
          e.display.lerp(e.target, Math.min(1, dt / 900));
          if (now - e.leavingSince > 1600) {
            removeGull(id);
            continue;
          }
        } else {
          const ahead = Math.min(0.25, (now - e.snapAt) / 1000);
          e.display.lerp(e.target.clone().addScaledVector(e.vel, ahead), smooth);
        }
        const moved = e.display.clone().sub(e.model.root.position);
        if (moved.lengthSq() > 1e-6) e.heading.lerp(moved.normalize(), Math.min(1, dt / 160));
        e.model.root.position.copy(e.display);
        if (e.heading.lengthSq() > 0.01) e.model.root.lookAt(e.display.clone().add(e.heading));
        e.model.animate(time, e.mode, e.heading.y);
        e.label.sprite.position.set(e.display.x, e.display.y + 3.2, e.display.z);
      }

      // simits: ballistic extrapolation; caught ones fly into the beak and vanish
      const g = WORLD.gravity;
      for (const [id, e] of simits) {
        if (e.caught) {
          const gull = gulls.get(e.caught.gull);
          const k = (now - e.caught.at) / 180;
          if (!gull || k >= 1) {
            removeSimit(id);
            continue;
          }
          const beak = gull.display.clone().addScaledVector(gull.heading, 1.8);
          e.mesh.position.lerpVectors(e.caught.from, beak, k);
          e.mesh.scale.setScalar(1.15 * (1 - k * 0.7));
          continue;
        }
        const t = Math.min(0.3, (now - e.snapAt) / 1000);
        const predicted = new THREE.Vector3(e.p.x + e.v.x * t, e.p.y + e.v.y * t + 0.5 * g * t * t, e.p.z + e.v.z * t);
        e.mesh.position.lerp(predicted, 1 - Math.exp(-dt / 50));
        e.mesh.rotation.x += e.spin.x * dt * 0.001;
        e.mesh.rotation.y += e.spin.y * dt * 0.001;
        e.mesh.rotation.z += e.spin.z * dt * 0.001;
      }

      for (let i = transients.length - 1; i >= 0; i--) {
        const t = transients[i];
        const k = (now - t.start) / t.life;
        if (k >= 1) {
          scene.remove(t.obj);
          t.dispose();
          transients.splice(i, 1);
        } else {
          t.update(Math.max(0, k));
        }
      }

      simitciLabel.sprite.position.set(SIMITCI_SPOT.x, SIMITCI_SPOT.y + 4.6, SIMITCI_SPOT.z);

      // gentle handheld camera
      camera.position.set(BASE_CAM.x + Math.sin(time * 0.23) * 1.5, BASE_CAM.y + Math.sin(time * 0.31) * 0.6, BASE_CAM.z);
      camera.lookAt(look.set(BASE_LOOK.x + Math.sin(time * 0.17) * 0.8, BASE_LOOK.y, BASE_LOOK.z));
      renderer.render(scene, camera);
    },

    dispose() {
      for (const id of [...gulls.keys()]) removeGull(id);
      for (const id of [...simits.keys()]) removeSimit(id);
      for (const t of transients) t.dispose();
      transients.length = 0;
      labels.dispose();
      simitciLabel.dispose();
      ferry.dispose();
      simitci.dispose();
      popups.one.dispose();
      popups.gold.dispose();
      smokeGeo.dispose();
      envRT.dispose();
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((m) => m.dispose());
      });
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
