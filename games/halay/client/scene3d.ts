import * as THREE from 'three';
import type { LiveUser } from '@canli/core';
import type { OverlayShell } from '@canli/core/client';
import { canvasTexture } from '../../shared/geo';
import { createLabelCache } from '../../shared/labels3d';
import type { GiftTier } from '../server/config';
import type { HalayView } from '../server/engine';
import {
  createCharacter,
  createCouple,
  createDavulcu,
  createWeddingSet,
  createZurnaci,
  disposeCharacterAssets,
  LOOK_COUNT,
  STAGE,
  type CharacterModel,
} from './models';

/** Characters are drawn at twice life size so they (and their names) read well on a phone. */
const SCALE = 2;
const RADIUS = 8;
const MAX_SPACING = 2.5;
/** The open line spans at most this much of the circle. */
const MAX_SPAN = Math.PI * 1.6;
/** Name tag width in world units (front dancers' tags end up ~350 px wide). */
const LABEL_W = 4.4;
const LABEL_Y = 4.6;
const LABEL_STEP = 1.25;
/** How far the line moves along the circle per eighth note. */
const ADVANCE_PER_EIGHTH = 0.075;
const CAM = new THREE.Vector3(0, 10, 23.5);
const LOOK = new THREE.Vector3(0, 3.4, -2);

type Label = ReturnType<ReturnType<typeof createLabelCache>['sprite']>;

interface DancerEntry {
  user: LiveUser;
  model: CharacterModel;
  label: Label;
  angle: number;
  index: number;
  bornAt: number;
  leavingSince: number;
  hopAt: number;
}

interface Transient {
  obj: THREE.Object3D;
  start: number;
  life: number;
  update(k: number, dt: number): void;
  dispose(): void;
}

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

const FIREWORK_COLORS = [0xff5252, 0xffd740, 0x69f0ae, 0x40c4ff, 0xea80fc, 0xffffff, 0xff9100];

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

  const labels = createLabelCache(shell, 60);
  const headTagTex = canvasTexture(512, 128, (g) => {
    g.fillStyle = 'rgba(183,28,28,0.92)';
    g.beginPath();
    g.roundRect(6, 10, 500, 108, 54);
    g.fill();
    g.strokeStyle = '#ffd54f';
    g.lineWidth = 8;
    g.stroke();
    g.font = 'bold 62px Arial';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#ffe082';
    g.fillText('🧣 HALAYBAŞI', 256, 68);
  });
  const headTag = new THREE.Sprite(new THREE.SpriteMaterial({ map: headTagTex, depthTest: false, transparent: true }));
  headTag.scale.set(3.6, 0.9, 1);
  headTag.renderOrder = 400;
  headTag.visible = false;
  const headRing = new THREE.Mesh(
    new THREE.RingGeometry(0.9, 1.25, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffd54f, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
  );
  headRing.visible = false;
  scene.add(headTag, headRing);

  const dancers = new Map<string, DancerEntry>();
  const transients: Transient[] = [];
  let order: string[] = [];
  let headId: string | null = null;
  let fever = false;
  let lastNow = performance.now();
  let lastBeat = 0;

  // shared effect assets
  const quadGeo = new THREE.PlaneGeometry(1, 1);
  const coinGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.08, 20).rotateX(Math.PI / 2);
  const coinMat = new THREE.MeshStandardMaterial({ color: 0xffd54f, metalness: 0.9, roughness: 0.25, emissive: 0x5a4000 });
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
  const confettiMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });

  function addTransient(obj: THREE.Object3D, life: number, update: Transient['update'], dispose: () => void = () => {}) {
    scene.add(obj);
    transients.push({ obj, start: lastNow, life, update, dispose });
  }

  const spacingAngle = () => Math.min(MAX_SPACING, (MAX_SPAN * RADIUS) / Math.max(1, order.length)) / RADIUS;
  const headAngle = (beat: number) => (beat * ADVANCE_PER_EIGHTH) / RADIUS;
  const posOnCircle = (angle: number, out: THREE.Vector3) => out.set(Math.sin(angle) * RADIUS, 0, Math.cos(angle) * RADIUS);

  function newDancer(user: LiveUser, index: number): DancerEntry {
    const model = createCharacter(hash(user.userId) % LOOK_COUNT);
    model.root.scale.setScalar(0.01);
    const label = labels.sprite(LABEL_W);
    label.show(user);
    scene.add(model.root, label.sprite);
    const e: DancerEntry = {
      user,
      model,
      label,
      angle: headAngle(lastBeat) - index * spacingAngle(),
      index,
      bornAt: lastNow,
      leavingSince: 0,
      hopAt: -1e9,
    };
    dancers.set(user.userId, e);
    return e;
  }

  function removeDancer(id: string) {
    const e = dancers.get(id);
    if (!e) return;
    scene.remove(e.model.root, e.label.sprite);
    e.label.dispose();
    dancers.delete(id);
  }

  function dancerPos(id: string | undefined): THREE.Vector3 {
    const e = id ? dancers.get(id) : undefined;
    if (!e) return new THREE.Vector3((Math.random() - 0.5) * 10, 3, 6);
    return e.model.root.position.clone().add(new THREE.Vector3(0, 3, 0));
  }

  // --- effects -------------------------------------------------------------------

  /** Gold coins fly from the gifter to the bride's chest. */
  function coinFlight(fromId: string | undefined, big: boolean) {
    const from = dancerPos(fromId);
    const to = couple.pinTarget();
    const n = big ? 5 : 1;
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(coinGeo, coinMat);
      m.scale.setScalar(big ? 0.9 : 0.7);
      const delay = i * 0.12;
      addTransient(m, 1100 + delay * 1000, (k) => {
        const local = k * (1.1 + delay) - delay;
        const t = Math.max(0, Math.min(1, local / 1.1));
        m.position.lerpVectors(from, to, t);
        m.position.y += Math.sin(t * Math.PI) * 6;
        m.rotation.y = t * 14;
        m.visible = local >= 0;
      });
    }
  }

  function moneyRain(count: number) {
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(quadGeo, noteMat);
      m.scale.set(1.3, 0.65, 1);
      const start = new THREE.Vector3((Math.random() - 0.5) * 2 * RADIUS * 1.2, 12 + Math.random() * 6, (Math.random() - 0.5) * 2 * RADIUS);
      const spin = new THREE.Vector3(Math.random() * 4, Math.random() * 4, Math.random() * 4);
      const sway = Math.random() * Math.PI * 2;
      addTransient(m, 4200, (k) => {
        const t = k * 4.2;
        m.position.set(start.x + Math.sin(t * 2 + sway) * 0.8, Math.max(0.05, start.y - t * 3.2), start.z + Math.cos(t * 1.7 + sway) * 0.6);
        m.rotation.set(spin.x * t, spin.y * t, spin.z * t);
      });
    }
  }

  function goldRain(count: number) {
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(coinGeo, coinMat);
      m.scale.setScalar(0.55);
      const start = new THREE.Vector3((Math.random() - 0.5) * 22, 14 + Math.random() * 10, (Math.random() - 0.5) * 18);
      const spin = 4 + Math.random() * 6;
      addTransient(m, 3600, (k) => {
        const t = k * 3.6;
        m.position.set(start.x, Math.max(0.1, start.y - t * t * 4), start.z);
        m.rotation.set(t * spin, t * spin * 0.7, 0);
      });
    }
  }

  function confetti(origin: THREE.Vector3, count: number) {
    const mesh = new THREE.InstancedMesh(quadGeo, confettiMat, count);
    mesh.frustumCulled = false;
    const parts = Array.from({ length: count }, () => ({
      p: origin.clone(),
      v: new THREE.Vector3((Math.random() - 0.5) * 16, 6 + Math.random() * 10, (Math.random() - 0.5) * 16),
      r: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0),
      s: new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8),
    }));
    const c = new THREE.Color();
    parts.forEach((_, i) => mesh.setColorAt(i, c.setHex(FIREWORK_COLORS[i % FIREWORK_COLORS.length])));
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const scl = new THREE.Vector3(0.28, 0.16, 1);
    addTransient(
      mesh,
      3500,
      (_k, dt) => {
        const d = dt / 1000;
        parts.forEach((pt, i) => {
          pt.v.y -= 9 * d;
          pt.v.multiplyScalar(Math.pow(0.4, d));
          pt.v.y = Math.max(pt.v.y, -2.2);
          pt.p.addScaledVector(pt.v, d);
          if (pt.p.y < 0.05) pt.p.y = 0.05;
          pt.r.x += pt.s.x * d;
          pt.r.y += pt.s.y * d;
          q.setFromEuler(pt.r);
          mesh.setMatrixAt(i, m.compose(pt.p, q, scl));
        });
        mesh.instanceMatrix.needsUpdate = true;
      },
      () => mesh.dispose(),
    );
  }

  function firework(delayMs: number) {
    const color = new THREE.Color(FIREWORK_COLORS[Math.floor(Math.random() * FIREWORK_COLORS.length)]);
    const burstAt = new THREE.Vector3((Math.random() - 0.5) * 34, 20 + Math.random() * 10, -12 - Math.random() * 16);
    const launch = new THREE.Vector3(burstAt.x * 0.9, 1, burstAt.z + 4);
    const N = 160;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(N * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color, size: 0.7, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    const vel = Array.from({ length: N }, () => new THREE.Vector3().randomDirection().multiplyScalar(7 + Math.random() * 4));
    const RISE = 0.7;
    const total = 2.8;
    const p = new THREE.Vector3();
    addTransient(
      points,
      delayMs + total * 1000,
      (k) => {
        const t = k * (delayMs / 1000 + total) - delayMs / 1000;
        points.visible = t >= 0;
        if (t < 0) return;
        if (t < RISE) {
          // the rocket: all particles together, rising
          p.copy(launch).lerp(burstAt, t / RISE);
          for (let i = 0; i < N; i++) pos.set([p.x, p.y - (i % 8) * 0.25, p.z], i * 3);
          mat.size = 0.45;
          mat.opacity = 1;
        } else {
          const b = t - RISE;
          const drag = (1 - Math.exp(-b * 1.6)) / 1.6;
          for (let i = 0; i < N; i++) {
            pos.set([burstAt.x + vel[i].x * drag, burstAt.y + vel[i].y * drag - b * b * 1.6, burstAt.z + vel[i].z * drag], i * 3);
          }
          mat.size = 0.8;
          mat.opacity = Math.max(0, 1 - b / (total - RISE));
        }
        geo.attributes.position.needsUpdate = true;
      },
      () => {
        geo.dispose();
        mat.dispose();
      },
    );
  }

  function giftFx(tier: GiftTier, user: LiveUser | undefined) {
    const id = user?.userId;
    switch (tier) {
      case 'taki':
        coinFlight(id, false);
        break;
      case 'para':
        moneyRain(36);
        break;
      case 'bilezik':
        coinFlight(id, true);
        confetti(new THREE.Vector3(0, 9, 0), 160);
        break;
      case 'fisek':
        for (let i = 0; i < 4; i++) firework(i * 350);
        confetti(new THREE.Vector3(0, 10, -4), 120);
        break;
      case 'sahne':
        for (let i = 0; i < 8; i++) firework(i * 300);
        goldRain(70);
        moneyRain(40);
        coinFlight(id, true);
        confetti(new THREE.Vector3(0, 10, 0), 220);
        break;
    }
  }

  // --- per-dancer animation ----------------------------------------------------------

  function animate(e: DancerEntry, beat: number, isHead: boolean, now: number) {
    const m = e.model;
    const amp = fever ? 1.35 : 1;
    const p = ((beat % 8) + 8) % 8;
    const count = Math.floor(p / 2);
    const lift = Math.sin(((p - count * 2) / 2) * Math.PI);
    // halay step: side, close, kick, dip
    m.legs[0].rotation.set(count === 2 ? -0.85 * lift * amp : 0, 0, count === 0 ? 0.28 * lift * amp : 0);
    m.legs[1].rotation.set(count === 3 ? -0.2 * lift : 0, 0, count === 1 ? -0.14 * lift : 0);
    m.body.position.y = count === 3 ? -0.09 * lift * amp : 0.045 * lift * amp;
    m.body.rotation.x = count === 3 ? 0.12 * lift : 0;
    m.body.rotation.z = fever ? Math.sin(beat * Math.PI * 2) * 0.07 : Math.sin((beat / 8) * Math.PI * 2) * 0.04;
    // pinky-hold: arms out towards the neighbours, swinging forward and back once per bar
    const swing = -0.38 * Math.sin((p / 8) * Math.PI * 2) * amp;
    m.arms[1].rotation.set(swing, 0, -0.62);
    if (isHead) {
      m.arms[0].rotation.set(0, 0, 2.55 + Math.sin(beat * Math.PI) * 0.25);
      m.mendil.visible = true;
      m.mendil.rotation.set(0, beat * 1.6, Math.sin(beat * Math.PI) * 0.6);
    } else {
      m.arms[0].rotation.set(swing, 0, 0.62);
      m.mendil.visible = false;
    }
    // "oley": a jump
    const ht = (now - e.hopAt) / 700;
    m.root.position.y = ht >= 0 && ht < 1 ? Math.sin(ht * Math.PI) * 1.4 : 0;
  }

  const tmp = new THREE.Vector3();

  return {
    canvas: renderer.domElement,

    sync(view) {
      fever = view.fever;
      const ids = view.dancers.map((d) => d.user.userId);
      order = ids;
      ids.forEach((id, i) => {
        const d = view.dancers[i];
        let e = dancers.get(id);
        if (e?.leavingSince) {
          removeDancer(id);
          e = undefined;
        }
        e ??= newDancer(d.user, i);
        e.index = i;
        if (e.user.nickname !== d.user.nickname || e.user.avatarUrl !== d.user.avatarUrl) {
          e.user = d.user;
          e.label.show(d.user);
        }
        if (d.hop && lastNow - e.hopAt > 900) e.hopAt = lastNow;
      });
      const present = new Set(ids);
      for (const [id, e] of dancers) if (!present.has(id) && !e.leavingSince) e.leavingSince = lastNow;
      headId = ids[0] ?? null;
      couple.setCoins(view.totalCoins > 0 ? Math.ceil(Math.sqrt(view.totalCoins) * 1.6) : 0);
    },

    fx(name, payload) {
      const p = (payload ?? {}) as { tier?: GiftTier; user?: LiveUser; id?: string };
      switch (name) {
        case 'gift':
          if (p.tier) giftFx(p.tier, p.user);
          break;
        case 'hop': {
          const e = p.id ? dancers.get(p.id) : undefined;
          if (e) e.hopAt = lastNow;
          break;
        }
        case 'fever':
          confetti(new THREE.Vector3(0, 9, 0), 140);
          break;
        case 'share':
          confetti(dancerPos(p.user?.userId), 80);
          break;
        case 'round_end':
          for (let i = 0; i < 5; i++) firework(i * 400);
          confetti(new THREE.Vector3(0, 10, 0), 200);
          break;
      }
    },

    render(now, dt, beat) {
      const pr = shell.pixelRatio();
      if (pr !== renderer.getPixelRatio()) renderer.setPixelRatio(pr);
      lastNow = now;
      lastBeat = beat;
      const time = now / 1000;

      const head = headAngle(beat);
      const spacing = spacingAngle();
      for (const [id, e] of dancers) {
        if (e.leavingSince) {
          const k = (now - e.leavingSince) / 600;
          if (k >= 1) {
            removeDancer(id);
            continue;
          }
          e.model.root.scale.setScalar(SCALE * (1 - k));
          e.label.sprite.visible = false;
          continue;
        }
        // ease towards the slot so re-ordering (a new halaybaşı) glides instead of jumping
        const target = head - e.index * spacing;
        e.angle += (target - e.angle) * Math.min(1, dt / 450);
        const pos = posOnCircle(e.angle, tmp);
        e.model.root.position.x = pos.x;
        e.model.root.position.z = pos.z;
        e.model.root.rotation.y = e.angle;
        const grow = Math.min(1, (now - e.bornAt) / 400);
        e.model.root.scale.setScalar(SCALE * (1 - Math.pow(1 - grow, 3)));
        const isHead = id === headId;
        animate(e, beat, isHead, now);
        // two rows of name tags so neighbours don't cover each other; nearer tags draw on top
        const y = LABEL_Y + (e.index % 2) * LABEL_STEP + e.model.root.position.y;
        e.label.sprite.position.set(pos.x, y, pos.z);
        e.label.sprite.renderOrder = 100 + Math.round((pos.z + RADIUS) * 10);
        e.label.sprite.visible = grow > 0.3;
        if (isHead) {
          headTag.position.set(pos.x, y + 1.0, pos.z);
          headRing.position.set(pos.x, 0.05, pos.z);
        }
      }
      const headEntry = headId ? dancers.get(headId) : undefined;
      headTag.visible = headRing.visible = !!headEntry && !headEntry.leavingSince;
      (headRing.material as THREE.MeshBasicMaterial).opacity = 0.55 + 0.35 * Math.abs(Math.sin(beat * Math.PI * 0.5));

      couple.update(time, beat);
      davulcu.update(beat, fever);
      zurnaci.update(beat, fever);
      set.update(time, beat, fever);
      floorLight.intensity = fever ? 2.2 + 1.6 * Math.exp(-((beat % 2) * 3)) : 2.2;
      floorLight.color.setHex(fever ? FIREWORK_COLORS[Math.floor(beat / 2) % FIREWORK_COLORS.length] : 0xffd9a0);

      camera.position.set(CAM.x + Math.sin(time * 0.13) * 1.6, CAM.y + Math.sin(time * 0.21) * 0.3, CAM.z);
      camera.lookAt(LOOK);

      for (let i = transients.length - 1; i >= 0; i--) {
        const t = transients[i];
        const k = (now - t.start) / t.life;
        if (k >= 1) {
          scene.remove(t.obj);
          t.dispose();
          transients.splice(i, 1);
          continue;
        }
        t.update(k, dt);
      }
      renderer.render(scene, camera);
    },

    dispose() {
      for (const id of [...dancers.keys()]) removeDancer(id);
      for (const t of transients) {
        scene.remove(t.obj);
        t.dispose();
      }
      transients.length = 0;
      labels.dispose();
      headTagTex.dispose();
      headTag.material.dispose();
      headRing.geometry.dispose();
      (headRing.material as THREE.Material).dispose();
      quadGeo.dispose();
      coinGeo.dispose();
      coinMat.dispose();
      noteTex.dispose();
      noteMat.dispose();
      confettiMat.dispose();
      couple.dispose();
      davulcu.dispose();
      zurnaci.dispose();
      set.dispose();
      disposeCharacterAssets();
      renderer.dispose();
    },
  };
}
