import * as THREE from 'three';
import type { LiveUser } from '@canli/core';
import type { OverlayShell } from '@canli/core/client';
import { createDanceFloor, PARTY_COLORS, type FloorDancer } from '../../shared/danceFloor';
import { canvasTexture } from '../../shared/geo';
import type { GiftTier } from '../server/config';
import type { HalayView } from '../server/engine';
import {
  createCharacter,
  createCouple,
  createDavulcu,
  createWeddingSet,
  createZurnaci,
  disposeCharacterAssets,
  HALAY_WARDROBE,
  LOOK_COUNT,
  STAGE,
} from './models';

/** Characters are drawn at twice life size so they (and their names) read well on a phone. */
const SCALE = 2;
const RADIUS = 8;
const CAM = new THREE.Vector3(0, 10, 23.5);
const LOOK = new THREE.Vector3(0, 3.4, -2);

export interface HalayScene {
  canvas: HTMLCanvasElement;
  sync(view: HalayView): void;
  fx(name: string, payload: unknown): void;
  render(now: number, dt: number, beat: number): void;
  dispose(): void;
}

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function createHalayScene(shell: OverlayShell, width: number, height: number, offsetX: number): HalayScene {
  const renderer = new THREE.WebGLRenderer({ antialias: shell.quality === 'high', powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.shadowMap.enabled = shell.quality === 'high';
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x1a1430, 60, 260);
  const camera = new THREE.PerspectiveCamera(46, (width + offsetX) / height, 0.5, 2000);
  camera.setViewOffset(width + offsetX, height, offsetX, 0, width, height);
  camera.position.copy(CAM);

  scene.add(new THREE.HemisphereLight(0x8a90c8, 0x2a1e14, 1.0));
  scene.add(new THREE.AmbientLight(0xffffff, 0.25));
  const key = new THREE.DirectionalLight(0xffe2b8, 2.0);
  key.position.set(4, 30, 20);
  key.target.position.set(0, 0, -4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 5, far: 80 });
  key.shadow.bias = -0.0006;
  scene.add(key, key.target);
  const stageLight = new THREE.PointLight(0xffb070, 3, 32, 1);
  stageLight.position.set(0, 9, STAGE.z + 4);
  const floorLight = new THREE.PointLight(0xffd9a0, 2.2, 26, 1);
  floorLight.position.set(0, 9, 2);
  scene.add(stageLight, floorLight);

  const set = createWeddingSet();
  const couple = createCouple();
  couple.root.scale.setScalar(SCALE);
  couple.root.position.set(0, STAGE.top, STAGE.z + 0.6);
  const davulcu = createDavulcu();
  davulcu.root.scale.setScalar(SCALE);
  davulcu.root.position.set(-6.2, STAGE.top, STAGE.z + 0.8);
  davulcu.root.rotation.y = 0.35;
  const zurnaci = createZurnaci();
  zurnaci.root.scale.setScalar(SCALE);
  zurnaci.root.position.set(-8.3, STAGE.top, STAGE.z + 0.2);
  zurnaci.root.rotation.y = 0.45;
  scene.add(set.root, couple.root, davulcu.root, zurnaci.root);

  let fever = false;

  /** Halay step: side, close, kick, dip; pinky-hold arms swinging once per bar. */
  function animate(d: FloorDancer, beat: number) {
    const m = d.model;
    const amp = fever ? 1.35 : 1;
    const p = ((beat % 8) + 8) % 8;
    const count = Math.floor(p / 2);
    const lift = Math.sin(((p - count * 2) / 2) * Math.PI);
    m.legs[0].rotation.set(count === 2 ? -0.85 * lift * amp : 0, 0, count === 0 ? 0.28 * lift * amp : 0);
    m.legs[1].rotation.set(count === 3 ? -0.2 * lift : 0, 0, count === 1 ? -0.14 * lift : 0);
    m.body.position.y = count === 3 ? -0.09 * lift * amp : 0.045 * lift * amp;
    m.body.rotation.x = count === 3 ? 0.12 * lift : 0;
    m.body.rotation.z = fever ? Math.sin(beat * Math.PI * 2) * 0.07 : Math.sin((beat / 8) * Math.PI * 2) * 0.04;
    const swing = -0.38 * Math.sin((p / 8) * Math.PI * 2) * amp;
    m.arms[1].rotation.set(swing, 0, -0.62);
    if (d.isHead) {
      m.arms[0].rotation.set(0, 0, 2.55 + Math.sin(beat * Math.PI) * 0.25);
      m.mendil.visible = true;
      m.mendil.rotation.set(0, beat * 1.6, Math.sin(beat * Math.PI) * 0.6);
    } else {
      m.arms[0].rotation.set(swing, 0, 0.62);
      m.mendil.visible = false;
    }
  }

  const floor = createDanceFloor(scene, shell, {
    scale: SCALE,
    radius: RADIUS,
    maxSpacing: 2.5,
    maxSpan: Math.PI * 1.6,
    labelW: 4.4,
    labelY: 4.6,
    labelStep: 1.25,
    advancePerEighth: 0.075,
    headTag: '🧣 HALAYBAŞI',
    create: (user) => createCharacter(hash(user.userId) % LOOK_COUNT, HALAY_WARDROBE),
    animate,
  });

  // gift effect assets
  const coinGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.08, 20).rotateX(Math.PI / 2);
  const coinMat = new THREE.MeshStandardMaterial({ color: 0xffd54f, metalness: 0.9, roughness: 0.25, emissive: 0x5a4000 });
  const noteGeo = new THREE.PlaneGeometry(1.3, 0.65);
  const noteTex = canvasTexture(256, 128, (g) => {
    g.fillStyle = '#c8e6c9';
    g.fillRect(0, 0, 256, 128);
    g.fillStyle = '#2e7d32';
    g.fillRect(8, 8, 240, 112);
    g.fillStyle = '#e8f5e9';
    g.font = 'bold 64px Arial';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('200 ₺', 128, 68);
  });
  const noteMat = new THREE.MeshStandardMaterial({ map: noteTex, side: THREE.DoubleSide, roughness: 0.8 });
  const coin = (s: number) => () => {
    const m = new THREE.Mesh(coinGeo, coinMat);
    m.scale.setScalar(s);
    return m;
  };
  const note = () => new THREE.Mesh(noteGeo, noteMat);

  function giftFx(tier: GiftTier, user: LiveUser | undefined) {
    const id = user?.userId;
    const pin = couple.pinTarget();
    switch (tier) {
      case 'taki':
        floor.fx.fly(id, pin, coin(0.7));
        break;
      case 'para':
        floor.fx.rain({ make: note, count: 36, lifeMs: 4200, flutter: true });
        break;
      case 'bilezik':
        floor.fx.fly(id, pin, coin(0.9), 5);
        floor.fx.confetti(new THREE.Vector3(0, 9, 0), 160);
        break;
      case 'fisek':
        for (let i = 0; i < 4; i++) floor.fx.firework(i * 350);
        floor.fx.confetti(new THREE.Vector3(0, 10, -4), 120);
        break;
      case 'sahne':
        for (let i = 0; i < 8; i++) floor.fx.firework(i * 300);
        floor.fx.rain({ make: coin(0.55), count: 70, lifeMs: 3600, area: [11, 9], height: [14, 24], spin: 8 });
        floor.fx.rain({ make: note, count: 40, lifeMs: 4200, flutter: true });
        floor.fx.fly(id, pin, coin(0.9), 5);
        floor.fx.confetti(new THREE.Vector3(0, 10, 0), 220);
        break;
    }
  }

  return {
    canvas: renderer.domElement,

    sync(view) {
      fever = view.fever;
      floor.sync(view.dancers);
      couple.setCoins(view.totalCoins > 0 ? Math.ceil(Math.sqrt(view.totalCoins) * 1.6) : 0);
    },

    fx(name, payload) {
      const p = (payload ?? {}) as { tier?: GiftTier; user?: LiveUser; id?: string };
      switch (name) {
        case 'gift':
          if (p.tier) giftFx(p.tier, p.user);
          break;
        case 'hop':
          floor.hop(p.id);
          break;
        case 'fever':
          floor.fx.confetti(new THREE.Vector3(0, 9, 0), 140);
          break;
        case 'share':
          floor.fx.confetti(floor.above(p.user?.userId), 80);
          break;
        case 'round_end':
          for (let i = 0; i < 5; i++) floor.fx.firework(i * 400);
          floor.fx.confetti(new THREE.Vector3(0, 10, 0), 200);
          break;
      }
    },

    render(now, dt, beat) {
      const pr = shell.pixelRatio();
      if (pr !== renderer.getPixelRatio()) renderer.setPixelRatio(pr);
      const time = now / 1000;
      floor.render(now, dt, beat);
      couple.update(time, beat);
      davulcu.update(beat, fever);
      zurnaci.update(beat, fever);
      set.update(time, beat, fever);
      floorLight.intensity = fever ? 2.2 + 1.6 * Math.exp(-((beat % 2) * 3)) : 2.2;
      floorLight.color.setHex(fever ? PARTY_COLORS[Math.floor(beat / 2) % PARTY_COLORS.length] : 0xffd9a0);
      camera.position.set(CAM.x + Math.sin(time * 0.13) * 1.6, CAM.y + Math.sin(time * 0.21) * 0.3, CAM.z);
      camera.lookAt(LOOK);
      renderer.render(scene, camera);
    },

    dispose() {
      floor.dispose();
      coinGeo.dispose();
      coinMat.dispose();
      noteGeo.dispose();
      noteTex.dispose();
      noteMat.dispose();
      couple.dispose();
      davulcu.dispose();
      zurnaci.dispose();
      set.dispose();
      disposeCharacterAssets();
      renderer.dispose();
    },
  };
}
