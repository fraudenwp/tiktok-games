import * as THREE from 'three';
import type { LiveUser } from '@canli/core';
import type { OverlayShell } from '@canli/core/client';
import { canvasTexture } from './geo';
import { createLabelCache } from './labels3d';
import type { CharacterModel } from './people';

/*
 * The line dance shared by the dance games: viewers stand on a slowly turning circle (so everyone
 * passes the camera and gets a big name tag), the leader gets a tag and a ring, and a set of party
 * effects (confetti, fireworks, falling objects, flying objects). Games bring the people models and
 * the moves.
 */

type Label = ReturnType<ReturnType<typeof createLabelCache>['sprite']>;

export interface FloorDancer {
  user: LiveUser;
  model: CharacterModel;
  label: Label;
  angle: number;
  index: number;
  isHead: boolean;
  bornAt: number;
  leavingSince: number;
  hopAt: number;
  /** 0 = in the line, 1 = stepped out (e.g. tired); eased by the floor. */
  out: number;
  outTarget: number;
}

export interface DanceFloorOptions {
  scale: number;
  radius: number;
  maxSpacing: number;
  /** The open line spans at most this angle of the circle. */
  maxSpan: number;
  labelW: number;
  labelY: number;
  labelStep: number;
  /** How far the line moves along the circle per eighth note. */
  advancePerEighth: number;
  headTag: string;
  create(user: LiveUser): CharacterModel;
  /** Per-frame moves for one dancer (legs, arms, body); the floor sets its place on the circle. */
  animate(d: FloorDancer, beat: number, now: number): void;
}

interface Transient {
  obj: THREE.Object3D;
  start: number;
  life: number;
  update(k: number, dt: number): void;
  dispose(): void;
}

export interface RainOptions {
  make(): THREE.Object3D;
  count: number;
  lifeMs?: number;
  /** Half-size of the area it falls over (x, z). */
  area?: [number, number];
  /** Start height range. */
  height?: [number, number];
  fall?: number;
  /** Side-to-side drift like paper; otherwise straight down with gravity. */
  flutter?: boolean;
  spin?: number;
}

export const PARTY_COLORS = [0xff5252, 0xffd740, 0x69f0ae, 0x40c4ff, 0xea80fc, 0xffffff, 0xff9100];

export function createDanceFloor(scene: THREE.Scene, shell: OverlayShell, o: DanceFloorOptions) {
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
    g.fillText(o.headTag, 256, 68, 480);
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

  const dancers = new Map<string, FloorDancer>();
  const transients: Transient[] = [];
  let order: string[] = [];
  let headId: string | null = null;
  let lastNow = performance.now();
  let lastBeat = 0;

  const quadGeo = new THREE.PlaneGeometry(1, 1);
  const confettiMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });

  const spacingAngle = () => Math.min(o.maxSpacing, (o.maxSpan * o.radius) / Math.max(1, order.length)) / o.radius;
  const headAngle = (beat: number) => (beat * o.advancePerEighth) / o.radius;

  function add(obj: THREE.Object3D, life: number, update: Transient['update'], dispose: () => void = () => {}) {
    scene.add(obj);
    transients.push({ obj, start: lastNow, life, update, dispose });
  }

  function newDancer(user: LiveUser, index: number): FloorDancer {
    const model = o.create(user);
    model.root.scale.setScalar(0.01);
    const label = labels.sprite(o.labelW);
    label.show(user);
    scene.add(model.root, label.sprite);
    const d: FloorDancer = {
      user,
      model,
      label,
      angle: headAngle(lastBeat) - index * spacingAngle(),
      index,
      isHead: false,
      bornAt: lastNow,
      leavingSince: 0,
      hopAt: -1e9,
      out: 0,
      outTarget: 0,
    };
    dancers.set(user.userId, d);
    return d;
  }

  function remove(id: string) {
    const d = dancers.get(id);
    if (!d) return;
    scene.remove(d.model.root, d.label.sprite);
    d.label.dispose();
    dancers.delete(id);
  }

  /** World point above a dancer's head (or a random spot in front when unknown). */
  function above(id: string | undefined): THREE.Vector3 {
    const d = id ? dancers.get(id) : undefined;
    if (!d) return new THREE.Vector3((Math.random() - 0.5) * 10, 3, 6);
    return d.model.root.position.clone().add(new THREE.Vector3(0, 3, 0));
  }

  const fx = {
    confetti(origin: THREE.Vector3, count: number) {
      const mesh = new THREE.InstancedMesh(quadGeo, confettiMat, count);
      mesh.frustumCulled = false;
      const parts = Array.from({ length: count }, () => ({
        p: origin.clone(),
        v: new THREE.Vector3((Math.random() - 0.5) * 16, 6 + Math.random() * 10, (Math.random() - 0.5) * 16),
        r: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0),
        s: new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8),
      }));
      const c = new THREE.Color();
      parts.forEach((_, i) => mesh.setColorAt(i, c.setHex(PARTY_COLORS[i % PARTY_COLORS.length])));
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const scl = new THREE.Vector3(0.28, 0.16, 1);
      add(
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
    },

    firework(delayMs: number, area: { x: number; y: [number, number]; z: [number, number] } = { x: 17, y: [20, 30], z: [-28, -12] }) {
      const color = new THREE.Color(PARTY_COLORS[Math.floor(Math.random() * PARTY_COLORS.length)]);
      const burstAt = new THREE.Vector3(
        (Math.random() - 0.5) * 2 * area.x,
        area.y[0] + Math.random() * (area.y[1] - area.y[0]),
        area.z[0] + Math.random() * (area.z[1] - area.z[0]),
      );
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
      add(
        points,
        delayMs + total * 1000,
        (k) => {
          const t = k * (delayMs / 1000 + total) - delayMs / 1000;
          points.visible = t >= 0;
          if (t < 0) return;
          if (t < RISE) {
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
    },

    /** Objects falling over the floor (banknotes, coins, fish...). */
    rain(r: RainOptions) {
      const life = r.lifeMs ?? 4000;
      const [ax, az] = r.area ?? [o.radius * 1.3, o.radius];
      const [h0, h1] = r.height ?? [12, 18];
      for (let i = 0; i < r.count; i++) {
        const obj = r.make();
        const start = new THREE.Vector3((Math.random() - 0.5) * 2 * ax, h0 + Math.random() * (h1 - h0), (Math.random() - 0.5) * 2 * az);
        const spin = new THREE.Vector3(Math.random(), Math.random(), Math.random()).multiplyScalar(r.spin ?? 4);
        const sway = Math.random() * Math.PI * 2;
        const delay = Math.random() * 0.4;
        add(obj, life, (k) => {
          const t = Math.max(0, k * (life / 1000) - delay);
          obj.visible = k * (life / 1000) >= delay;
          if (r.flutter) {
            obj.position.set(start.x + Math.sin(t * 2 + sway) * 0.8, Math.max(0.05, start.y - t * (r.fall ?? 3.2)), start.z + Math.cos(t * 1.7 + sway) * 0.6);
          } else {
            obj.position.set(start.x, Math.max(0.1, start.y - t * t * (r.fall ?? 4)), start.z);
          }
          obj.rotation.set(spin.x * t, spin.y * t, spin.z * t);
        });
      }
    },

    /** Objects flying in an arc from a dancer (by id) to a point. */
    fly(fromId: string | undefined, to: THREE.Vector3, make: () => THREE.Object3D, count = 1, arc = 6, ms = 1100) {
      const from = above(fromId);
      for (let i = 0; i < count; i++) {
        const obj = make();
        const delay = i * 0.12;
        const dur = ms / 1000;
        add(obj, ms + delay * 1000, (k) => {
          const local = k * (dur + delay) - delay;
          const t = Math.max(0, Math.min(1, local / dur));
          obj.position.lerpVectors(from, to, t);
          obj.position.y += Math.sin(t * Math.PI) * arc;
          obj.rotation.y = t * 14;
          obj.visible = local >= 0;
        });
      }
    },

    /** Objects bursting up out of a dancer and falling around (e.g. fish). */
    fountain(fromId: string | undefined, make: () => THREE.Object3D, count: number, lifeMs = 2200) {
      const from = above(fromId);
      for (let i = 0; i < count; i++) {
        const obj = make();
        const v = new THREE.Vector3((Math.random() - 0.5) * 7, 7 + Math.random() * 6, (Math.random() - 0.5) * 7);
        const spin = 6 + Math.random() * 8;
        add(obj, lifeMs, (k) => {
          const t = k * (lifeMs / 1000);
          obj.position.set(from.x + v.x * t, Math.max(0.1, from.y + v.y * t - 9 * t * t), from.z + v.z * t);
          obj.rotation.set(t * spin, t * spin * 0.6, 0);
        });
      }
    },
  };

  return {
    fx,
    above,
    get: (id: string) => dancers.get(id),
    all: () => dancers.values(),

    /** Applies the server's line (in order, [0] = leader). */
    sync(list: { user: LiveUser; hop?: boolean }[]) {
      const ids = list.map((d) => d.user.userId);
      order = ids;
      ids.forEach((id, i) => {
        const v = list[i];
        let d = dancers.get(id);
        if (d?.leavingSince) {
          remove(id);
          d = undefined;
        }
        d ??= newDancer(v.user, i);
        d.index = i;
        if (d.user.nickname !== v.user.nickname || d.user.avatarUrl !== v.user.avatarUrl) {
          d.user = v.user;
          d.label.show(v.user);
        }
        if (v.hop && lastNow - d.hopAt > 900) d.hopAt = lastNow;
      });
      const present = new Set(ids);
      for (const [id, d] of dancers) if (!present.has(id) && !d.leavingSince) d.leavingSince = lastNow;
      headId = ids[0] ?? null;
    },

    hop(id: string | undefined) {
      const d = id ? dancers.get(id) : undefined;
      if (d) d.hopAt = lastNow;
    },

    render(now: number, dt: number, beat: number) {
      lastNow = now;
      lastBeat = beat;
      const head = headAngle(beat);
      const spacing = spacingAngle();
      for (const [id, d] of dancers) {
        if (d.leavingSince) {
          const k = (now - d.leavingSince) / 600;
          if (k >= 1) {
            remove(id);
            continue;
          }
          d.model.root.scale.setScalar(o.scale * (1 - k));
          d.label.sprite.visible = false;
          continue;
        }
        // ease towards the slot so re-ordering (a new leader) glides instead of jumping
        d.angle += (head - d.index * spacing - d.angle) * Math.min(1, dt / 450);
        d.out += (d.outTarget - d.out) * Math.min(1, dt / 500);
        const r = o.radius + d.out * 3.2;
        d.model.root.position.x = Math.sin(d.angle) * r;
        d.model.root.position.z = Math.cos(d.angle) * r;
        d.model.root.rotation.y = d.angle;
        const grow = Math.min(1, (now - d.bornAt) / 400);
        d.model.root.scale.setScalar(o.scale * (1 - Math.pow(1 - grow, 3)));
        d.isHead = id === headId;
        const ht = (now - d.hopAt) / 700;
        d.model.root.position.y = ht >= 0 && ht < 1 ? Math.sin(ht * Math.PI) * 1.4 : 0;
        o.animate(d, beat, now);
        // two rows of name tags so neighbours don't cover each other; nearer tags draw on top
        const pos = d.model.root.position;
        const y = o.labelY + (d.index % 2) * o.labelStep + Math.max(0, pos.y) - d.out * 1.4;
        d.label.sprite.position.set(pos.x, y, pos.z);
        d.label.sprite.renderOrder = 100 + Math.round((pos.z + o.radius + 4) * 10);
        d.label.sprite.visible = grow > 0.3;
        if (d.isHead) {
          headTag.position.set(pos.x, y + 1.0, pos.z);
          headRing.position.set(pos.x, 0.05, pos.z);
        }
      }
      const h = headId ? dancers.get(headId) : undefined;
      headTag.visible = headRing.visible = !!h && !h.leavingSince;
      (headRing.material as THREE.MeshBasicMaterial).opacity = 0.55 + 0.35 * Math.abs(Math.sin(beat * Math.PI * 0.5));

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
    },

    dispose() {
      for (const id of [...dancers.keys()]) remove(id);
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
      confettiMat.dispose();
    },
  };
}

export type DanceFloor = ReturnType<typeof createDanceFloor>;
