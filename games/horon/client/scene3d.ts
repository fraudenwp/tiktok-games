import * as THREE from 'three';
import type { LiveUser } from '@canli/core';
import type { OverlayShell } from '@canli/core/client';
import { createDanceFloor, type FloorDancer } from '../../shared/danceFloor';
import { createCharacter, disposeCharacterAssets, LOOK_COUNT } from '../../shared/people';
import type { GiftTier } from '../server/config';
import type { HoronView } from '../server/engine';
import { createKemenceci, createProps, createTulumcu, createYaylaSet, KARADENIZ_WARDROBE, type PropKind } from './models';

const SCALE = 2;
const RADIUS = 8;
const CAM = new THREE.Vector3(0, 10, 23.5);
const LOOK = new THREE.Vector3(0, 3.4, -2);
/** Move size per tempo level (ağır, horon, sıkı, deli). */
const AMP = [0.7, 1, 1.25, 1.5];

export interface HoronScene {
  canvas: HTMLCanvasElement;
  sync(view: HoronView): void;
  fx(name: string, payload: unknown): void;
  render(now: number, dt: number, beat: number): void;
  dispose(): void;
}

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

const RAIN_PROPS: Record<string, PropKind> = { hamsi: 'hamsi', misir: 'misir', cay: 'cay', kahve: 'kahve', borek: 'borek', kuymak: 'kuymak' };

export function createHoronScene(shell: OverlayShell, width: number, height: number, offsetX: number): HoronScene {
  const renderer = new THREE.WebGLRenderer({ antialias: shell.quality === 'high', powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.shadowMap.enabled = shell.quality === 'high';
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const fog = new THREE.Fog(0xcdd6d4, 45, 220);
  scene.fog = fog;
  const camera = new THREE.PerspectiveCamera(46, (width + offsetX) / height, 0.5, 2000);
  camera.setViewOffset(width + offsetX, height, offsetX, 0, width, height);
  camera.position.copy(CAM);

  scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x3d5a2a, 1.1));
  const sun = new THREE.DirectionalLight(0xfff1d6, 1.6);
  sun.position.set(-12, 34, 22);
  sun.target.position.set(0, 0, -4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 5, far: 90 });
  sun.shadow.bias = -0.0006;
  scene.add(sun, sun.target);

  const set = createYaylaSet();
  const kemenceci = createKemenceci();
  kemenceci.root.scale.setScalar(SCALE);
  kemenceci.root.position.set(-10.5, 0, -6);
  kemenceci.root.rotation.y = 0.6;
  const tulumcu = createTulumcu();
  tulumcu.root.scale.setScalar(SCALE);
  tulumcu.root.position.set(-7.6, 0, -10);
  tulumcu.root.rotation.y = 0.45;
  scene.add(set.root, kemenceci.root, tulumcu.root);
  const props = createProps();

  let tempo = 1;
  let move: HoronView['move'] = null;
  let kneel = 0;
  let shimmyAll = 0;
  let finale = false;
  const shimmy = new Set<string>();
  const stamina = new Map<string, number>();
  let kemenceSoloUntil = 0;
  let tulumSoloUntil = 0;
  let sunUntil = 0;
  let sunK = 0;
  let rainUntil = 0;
  let lastNow = performance.now();

  /** Horon: quick small steps, knees bouncing, arms linked at shoulder height, shoulders shaking. */
  function animate(d: FloorDancer, beat: number, now: number) {
    const m = d.model;
    const amp = AMP[tempo] ?? 1;
    const frac = beat - Math.floor(beat);
    const lift = Math.sin(frac * Math.PI) * 0.26 * amp;
    const left = Math.floor(beat) % 2 === 0;
    const shake = (shimmy.has(d.user.userId) ? 1 : 0) + shimmyAll;
    const jitter = Math.min(1, shake) * Math.sin(now * 0.075);
    const sit = d.out;
    const crouch = kneel * (1 - sit);
    m.legs[0].rotation.set(-(left ? lift : 0) - crouch * 1.25 - sit * 1.45, 0, 0);
    m.legs[1].rotation.set(-(left ? 0 : lift) - crouch * 1.25 - sit * 1.45, 0, 0);
    m.body.position.y = -Math.abs(Math.sin(beat * Math.PI)) * 0.05 * amp - crouch * 0.55 - sit * 0.85 + jitter * 0.03;
    m.body.rotation.x = crouch * 0.25 - sit * 0.15;
    m.body.rotation.z = jitter * 0.12 + Math.sin(beat * Math.PI) * 0.03 * amp;
    // arms linked with the neighbours at shoulder height (down when sitting)
    const armUp = (1.2 + Math.sin(beat * Math.PI * 2) * 0.06 * amp + jitter * 0.15) * (1 - sit) + 0.2 * sit;
    m.arms[1].rotation.set(0, 0, -armUp);
    if (d.isHead && sit < 0.5) {
      m.arms[0].rotation.set(0, 0, 2.6 + Math.sin(beat * Math.PI) * 0.25);
      m.mendil.visible = true;
      m.mendil.rotation.set(0, beat * 1.8, Math.sin(beat * Math.PI) * 0.6);
    } else {
      m.arms[0].rotation.set(0, 0, armUp);
      m.mendil.visible = false;
    }
    // name tag colour: white -> red as the Son Horon drains, grey once out
    const mat = d.label.sprite.material;
    if (d.outTarget > 0) mat.color.setHex(0x888888);
    else if (finale) {
      const s = (stamina.get(d.user.userId) ?? 100) / 100;
      mat.color.setRGB(1, 0.35 + 0.65 * s, 0.35 + 0.65 * s);
    } else mat.color.setHex(0xffffff);
  }

  const floor = createDanceFloor(scene, shell, {
    scale: SCALE,
    radius: RADIUS,
    maxSpacing: 2.5,
    maxSpan: Math.PI * 1.6,
    labelW: 4.4,
    labelY: 4.6,
    labelStep: 1.25,
    advancePerEighth: 0.06,
    headTag: '🧣 HORONBAŞI',
    create: (user) => createCharacter(hash(user.userId) % LOOK_COUNT, KARADENIZ_WARDROBE),
    animate,
  });

  // real rain (poll result "yağmur")
  const RAIN_N = 700;
  const rainPos = new Float32Array(RAIN_N * 6);
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xbfd4e6, transparent: true, opacity: 0.55 }));
  rain.frustumCulled = false;
  rain.visible = false;
  scene.add(rain);
  const drops = Array.from({ length: RAIN_N }, () => new THREE.Vector3((Math.random() - 0.5) * 40, Math.random() * 25, (Math.random() - 0.5) * 30 - 2));

  const rainOf = (kind: PropKind, count: number) => floor.fx.rain({ make: props.make(kind), count, lifeMs: 3800, height: [12, 20], spin: 6 });

  function giftFx(tier: GiftTier, user: LiveUser | undefined) {
    const id = user?.userId;
    switch (tier) {
      case 'hamsi':
        floor.fx.fountain(id, props.make('hamsi', 1.4), 14);
        break;
      case 'kemence':
        kemenceSoloUntil = lastNow + 6000;
        floor.fx.confetti(kemenceci.root.position.clone().add(new THREE.Vector3(0, 5, 0)), 60);
        break;
      case 'tulum':
        tulumSoloUntil = lastNow + 8000;
        floor.fx.confetti(tulumcu.root.position.clone().add(new THREE.Vector3(0, 5, 0)), 90);
        break;
      case 'yayla':
        sunUntil = lastNow + 15_000;
        for (let i = 0; i < 4; i++) floor.fx.firework(i * 350);
        floor.fx.confetti(new THREE.Vector3(0, 10, 0), 160);
        break;
      case 'efsane':
        sunUntil = lastNow + 20_000;
        kemenceSoloUntil = tulumSoloUntil = lastNow + 8000;
        for (let i = 0; i < 8; i++) floor.fx.firework(i * 300);
        rainOf('hamsi', 60);
        floor.fx.fountain(id, props.make('hamsi', 1.4), 20);
        floor.fx.confetti(new THREE.Vector3(0, 10, 0), 220);
        break;
    }
  }

  function pollFx(key: string) {
    const kind = RAIN_PROPS[key];
    if (kind) rainOf(kind, kind === 'hamsi' ? 50 : 32);
    else if (key === 'kemence') kemenceSoloUntil = lastNow + 8000;
    else if (key === 'tulum') tulumSoloUntil = lastNow + 8000;
    else if (key === 'yagmur') rainUntil = lastNow + 9000;
    else if (key === 'gunes') sunUntil = lastNow + 15_000;
    floor.fx.confetti(new THREE.Vector3(0, 9, 0), 120);
  }

  return {
    canvas: renderer.domElement,

    sync(view) {
      tempo = view.tempo;
      move = view.move;
      finale = view.phase === 'finale';
      floor.sync(view.dancers);
      shimmy.clear();
      for (const d of view.dancers) {
        if (d.shimmy) shimmy.add(d.user.userId);
        stamina.set(d.user.userId, d.stamina);
        const fd = floor.get(d.user.userId);
        if (fd) fd.outTarget = d.out ? 1 : 0;
      }
    },

    fx(name, payload) {
      const p = (payload ?? {}) as { tier?: GiftTier; user?: LiveUser; id?: string; key?: string };
      switch (name) {
        case 'gift':
          if (p.tier) giftFx(p.tier, p.user);
          break;
        case 'hop':
          floor.hop(p.id);
          break;
        case 'poll_end':
          if (p.key) pollFx(p.key);
          break;
        case 'share':
          floor.fx.confetti(floor.above(p.user?.userId), 80);
          break;
        case 'finale_start':
          floor.fx.confetti(new THREE.Vector3(0, 9, 0), 120);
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
      lastNow = now;
      const ease = Math.min(1, dt / 250);
      kneel += ((move === 'kneel' ? 1 : 0) - kneel) * ease;
      shimmyAll += ((move === 'shimmy' ? 1 : 0) - shimmyAll) * ease;
      floor.render(now, dt, beat);
      kemenceci.update(beat, tempo, now < kemenceSoloUntil);
      tulumcu.update(beat, tempo, now < tulumSoloUntil);

      // weather: sun breaks through the mist, or it rains
      sunK += ((now < sunUntil ? 1 : 0) - sunK) * Math.min(1, dt / 1200);
      set.setSun(sunK);
      set.update();
      sun.intensity = 1.6 + sunK * 1.2;
      fog.far = 220 + sunK * 300;
      rain.visible = now < rainUntil;
      if (rain.visible) {
        const fall = (dt / 1000) * 28;
        drops.forEach((p, i) => {
          p.y -= fall;
          if (p.y < 0) p.y += 25;
          rainPos.set([p.x, p.y, p.z, p.x - 0.05, p.y + 0.7, p.z], i * 6);
        });
        rainGeo.attributes.position.needsUpdate = true;
      }

      const time = now / 1000;
      camera.position.set(CAM.x + Math.sin(time * 0.13) * 1.6, CAM.y + Math.sin(time * 0.21) * 0.3, CAM.z);
      camera.lookAt(LOOK);
      renderer.render(scene, camera);
    },

    dispose() {
      floor.dispose();
      props.dispose();
      rainGeo.dispose();
      (rain.material as THREE.Material).dispose();
      kemenceci.dispose();
      tulumcu.dispose();
      set.dispose();
      disposeCharacterAssets();
      renderer.dispose();
    },
  };
}
