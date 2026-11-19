import * as THREE from 'three';
import type { LiveUser } from '@canli/core';
import type { OverlayShell } from '@canli/core/client';
import type { TeamId } from '../server/config';
import type { ActiveAction } from '../server/engine';
import { createLabelCache } from '../../shared/labels3d';

// World units are metres. Red defends the goal at x = -HALF_L and attacks +x.
const HALF_L = 55;
const HALF_W = 35;
const GOAL_HALF = 3.66;
const CROSSBAR = 2.44;
const TEAMS: TeamId[] = ['red', 'blue'];
/** Red fans sit on the far stand, blue fans on the near (camera side) stand. */
const STAND_SIDE: Record<TeamId, number> = { red: -1, blue: 1 };
const STAND_COLS = 20;
const STAND_ROWS = 3;
const BASE_CAM = new THREE.Vector3(0, 112, 86);
const BASE_LOOK = new THREE.Vector3(0, 0, 6);
const LABEL_HEIGHT = 7.6;
const PLAYER_SCALE = 1.8;

/** Outfield lines (defence -> attack) for each number of outfield players. */
const LINES: Record<number, number[]> = { 4: [2, 1, 1], 5: [2, 2, 1], 6: [3, 2, 1], 7: [3, 3, 1], 8: [4, 3, 1], 9: [4, 3, 2], 10: [4, 4, 2] };

/** Home positions for a red team of n players: keeper first, striker last. Blue is mirrored. */
function formation(n: number): [number, number][] {
  const lines = LINES[n - 1] ?? [4, 4, 2];
  const xs = [-HALF_L * 0.62, -HALF_L * 0.33, -HALF_L * 0.08];
  const out: [number, number][] = [[-HALF_L + 4, 0]];
  lines.forEach((count, li) => {
    for (let k = 0; k < count; k++) {
      const z = count === 1 ? 0 : -HALF_W * 0.72 + (k * HALF_W * 1.44) / (count - 1);
      out.push([xs[li], z]);
    }
  });
  return out;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const clamp01 = (v: number) => clamp(v, 0, 1);
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

interface Player {
  group: THREE.Group;
  shirt: THREE.MeshStandardMaterial;
  /** Current (smoothed) position on the pitch. */
  pos: THREE.Vector3;
  label: ReturnType<ReturnType<typeof createLabelCache>['sprite']>;
}

interface Fan {
  sprite: THREE.Sprite;
  texture: THREE.CanvasTexture;
  baseY: number;
}

interface Flight {
  data: ActiveAction;
  start: number;
  dir: number;
  from: THREE.Vector3;
  target: THREE.Vector3;
  corner: THREE.Vector3 | null;
  arc: number;
  curve: number;
}

export interface Scene3D {
  canvas: HTMLCanvasElement;
  setTeamColors(colors: Record<TeamId, number>): void;
  setStand(team: TeamId, users: LiveUser[]): void;
  /** Viewers playing the characters, from the keeper (index 0) to the striker (last). Also sets the team size. */
  setLineup(team: TeamId, lineup: (LiveUser | null)[]): void;
  /** Starts the animation of an action that began `elapsedMs` ago (no-op if it is already playing). */
  playAction(a: ActiveAction, elapsedMs: number): void;
  clearAction(): void;
  wave(team: TeamId): void;
  flag(team: TeamId): void;
  bus(team: TeamId): void;
  goal(team: TeamId): void;
  render(now: number, dt: number): void;
  dispose(): void;
}

function pitchTexture(): THREE.CanvasTexture {
  const ppm = 18;
  const c = document.createElement('canvas');
  c.width = HALF_L * 2 * ppm;
  c.height = HALF_W * 2 * ppm;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 14; i++) {
    g.fillStyle = i % 2 ? '#2f8f3a' : '#37a043';
    g.fillRect((c.width / 14) * i, 0, c.width / 14 + 1, c.height);
  }
  g.strokeStyle = 'rgba(255,255,255,0.92)';
  g.lineWidth = 6;
  const m = (v: number) => v * ppm;
  const cx = c.width / 2;
  const cy = c.height / 2;
  g.strokeRect(3, 3, c.width - 6, c.height - 6);
  g.beginPath();
  g.moveTo(cx, 0);
  g.lineTo(cx, c.height);
  g.stroke();
  g.beginPath();
  g.arc(cx, cy, m(9.15), 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#ffffff';
  for (const right of [false, true]) {
    const x = (d: number) => (right ? c.width - m(d) : m(d));
    g.strokeRect(Math.min(x(0), x(16.5)), cy - m(20.15), m(16.5), m(40.3));
    g.strokeRect(Math.min(x(0), x(5.5)), cy - m(9.15), m(5.5), m(18.3));
    g.beginPath();
    g.arc(x(11), cy, 6, 0, Math.PI * 2);
    g.fill();
    for (const cyCorner of [0, c.height]) {
      g.beginPath();
      g.arc(right ? c.width : 0, cyCorner, m(1), 0, Math.PI * 2);
      g.stroke();
    }
  }
  g.beginPath();
  g.arc(cx, cy, 6, 0, Math.PI * 2);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function seat(team: TeamId, i: number): THREE.Vector3 {
  const row = Math.floor(i / STAND_COLS) % STAND_ROWS;
  const col = i % STAND_COLS;
  const side = STAND_SIDE[team];
  return new THREE.Vector3(-HALF_L + 8 + (col * (HALF_L * 2 - 16)) / (STAND_COLS - 1), 1.2 * (row + 1) + 1.6, side * (HALF_W + 5 + row * 3));
}

function disposeTree(obj: THREE.Object3D) {
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    mesh.geometry?.dispose();
    const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
    (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => x.dispose());
  });
}

/**
 * The 3D pitch of "Mahalle Maçı": lit and shadowed field, full teams that move with the play,
 * goals with nets, stands with fan avatar billboards, a ball that flies in 3D arcs (crosses, headers,
 * curling free kicks) and a camera that follows the action.
 */
export function createScene3D(shell: OverlayShell, width: number, height: number, offsetX: number): Scene3D {
  const renderer = new THREE.WebGLRenderer({ antialias: shell.quality === 'high', powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.shadowMap.enabled = shell.quality === 'high';
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d2a17);
  scene.fog = new THREE.Fog(0x0d2a17, 140, 260);

  // Shift the projection centre left so the action sits outside TikTok's right-hand button column.
  const camera = new THREE.PerspectiveCamera(38, (width + offsetX) / height, 0.5, 500);
  camera.setViewOffset(width + offsetX, height, offsetX, 0, width, height);
  camera.position.copy(BASE_CAM);
  const look = BASE_LOOK.clone();
  camera.lookAt(look);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x1f4d27, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(30, 80, 40);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -75, right: 75, top: 60, bottom: -60, near: 10, far: 220 });
  scene.add(sun);

  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => {
    disposables.push(x);
    return x;
  };

  // ground + pitch
  const surround = new THREE.Mesh(keep(new THREE.PlaneGeometry(240, 200)), keep(new THREE.MeshStandardMaterial({ color: 0x1d5e28, roughness: 1 })));
  surround.rotation.x = -Math.PI / 2;
  surround.position.y = -0.02;
  surround.receiveShadow = true;
  const pitch = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(HALF_L * 2, HALF_W * 2)),
    keep(new THREE.MeshStandardMaterial({ map: keep(pitchTexture()), roughness: 0.95 })),
  );
  pitch.rotation.x = -Math.PI / 2;
  pitch.receiveShadow = true;
  scene.add(surround, pitch);

  // goals (netMats keyed by the defending team) and corner flags
  const white = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }));
  const postGeo = keep(new THREE.CylinderGeometry(0.14, 0.14, CROSSBAR, 10));
  const barGeo = keep(new THREE.CylinderGeometry(0.14, 0.14, GOAL_HALF * 2 + 0.28, 10));
  const netGeo = keep(new THREE.BoxGeometry(2.2, CROSSBAR, GOAL_HALF * 2, 4, 6, 12));
  const netMats = {} as Record<TeamId, THREE.MeshBasicMaterial>;
  const flagPole = keep(new THREE.CylinderGeometry(0.05, 0.05, 1.8, 6));
  const flagCloth = keep(new THREE.PlaneGeometry(0.7, 0.5));
  const flagMat = keep(new THREE.MeshStandardMaterial({ color: 0xffd600, side: THREE.DoubleSide }));
  for (const team of TEAMS) {
    const x = team === 'red' ? -HALF_L : HALF_L;
    for (const z of [-GOAL_HALF, GOAL_HALF]) {
      const post = new THREE.Mesh(postGeo, white);
      post.position.set(x, CROSSBAR / 2, z);
      post.castShadow = true;
      scene.add(post);
    }
    const bar = new THREE.Mesh(barGeo, white);
    bar.rotation.x = Math.PI / 2;
    bar.position.set(x, CROSSBAR, 0);
    bar.castShadow = true;
    netMats[team] = keep(new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.45 }));
    const net = new THREE.Mesh(netGeo, netMats[team]);
    net.position.set(x + Math.sign(x) * 1.1, CROSSBAR / 2, 0);
    scene.add(bar, net);
    for (const z of [-HALF_W, HALF_W]) {
      const pole = new THREE.Mesh(flagPole, white);
      pole.position.set(x, 0.9, z);
      const cloth = new THREE.Mesh(flagCloth, flagMat);
      cloth.position.set(x + 0.35 * -Math.sign(x), 1.55, z);
      scene.add(pole, cloth);
    }
  }

  // stands + team coloured advertising boards
  const concrete = keep(new THREE.MeshStandardMaterial({ color: 0x5b6573, roughness: 0.9 }));
  const boardGeo = keep(new THREE.BoxGeometry(HALF_L * 2 + 2, 1, 0.3));
  const boardMats = {} as Record<TeamId, THREE.MeshStandardMaterial>;
  for (const team of TEAMS) {
    const side = STAND_SIDE[team];
    for (let row = 0; row < STAND_ROWS; row++) {
      const h = 1.2 * (row + 1);
      const step = new THREE.Mesh(keep(new THREE.BoxGeometry(HALF_L * 2, h, 3)), concrete);
      step.position.set(0, h / 2, side * (HALF_W + 5 + row * 3));
      step.receiveShadow = true;
      step.castShadow = true;
      scene.add(step);
    }
    boardMats[team] = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }));
    const board = new THREE.Mesh(boardGeo, boardMats[team]);
    board.position.set(0, 0.5, side * (HALF_W + 2.4));
    board.castShadow = true;
    scene.add(board);
  }

  // players: built on demand for the team size the server sends
  const capsule = keep(new THREE.CapsuleGeometry(0.55, 1.1, 4, 12));
  const headGeo = keep(new THREE.SphereGeometry(0.42, 16, 12));
  const skin = keep(new THREE.MeshStandardMaterial({ color: 0xe0b48a, roughness: 0.8 }));
  const labels = createLabelCache(shell, 200);
  const players: Record<TeamId, Player[]> = { red: [], blue: [] };
  const home: Record<TeamId, [number, number][]> = { red: [], blue: [] };
  const lineups: Record<TeamId, (LiveUser | null)[]> = { red: [], blue: [] };
  const teamColor: Record<TeamId, number> = { red: 0xe53935, blue: 0x1e88e5 };
  const crowdUser = (team: TeamId): LiveUser => ({ userId: `crowd:${team}`, uniqueId: `crowd:${team}`, nickname: 'Taraftarlar', avatarUrl: '' });

  function buildTeam(team: TeamId, n: number) {
    for (const p of players[team]) {
      scene.remove(p.group, p.label.sprite);
      p.shirt.dispose();
      p.label.dispose();
    }
    const red = formation(n);
    home[team] = team === 'red' ? red : red.map(([x, z]) => [-x, -z]);
    players[team] = home[team].map(([x, z], i) => {
      const shirt = new THREE.MeshStandardMaterial({ color: i === 0 ? 0xfdd835 : teamColor[team], roughness: 0.6 });
      const body = new THREE.Mesh(capsule, shirt);
      body.position.y = 1.15;
      body.castShadow = true;
      const head = new THREE.Mesh(headGeo, skin);
      head.position.y = 2.65;
      head.castShadow = true;
      const group = new THREE.Group();
      group.add(body, head);
      group.scale.setScalar(PLAYER_SCALE);
      group.position.set(x, 0, z);
      const label = labels.sprite(11);
      scene.add(group, label.sprite);
      return { group, shirt, pos: new THREE.Vector3(x, 0, z), label };
    });
  }
  buildTeam('red', 11);
  buildTeam('blue', 11);

  const ball = new THREE.Mesh(keep(new THREE.SphereGeometry(0.55, 24, 16)), keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 })));
  ball.castShadow = true;
  ball.position.set(0, 0.55, 0);
  scene.add(ball);

  // dynamic state
  const fans: Record<TeamId, Map<string, Fan>> = { red: new Map(), blue: new Map() };
  const waveStart: Record<TeamId, number> = { red: -1e9, blue: -1e9 };
  const transient: { obj: THREE.Object3D; until: number; update(now: number): void }[] = [];
  let flight: Flight | null = null;
  let shakeUntil = 0;
  let netFlash: { scorer: TeamId; until: number } | null = null;

  function removeFan(f: Fan) {
    scene.remove(f.sprite);
    f.sprite.material.dispose();
    f.texture.dispose();
  }

  function flightFor(a: ActiveAction, start: number): Flight {
    const dir = a.team === 'red' ? 1 : -1;
    const lane = ((a.id * 37) % 100) / 100 - 0.5; // deterministic per action, in [-0.5, 0.5)
    const goalX = dir * (HALF_L + 0.8);
    let from: THREE.Vector3;
    let corner: THREE.Vector3 | null = null;
    switch (a.kind) {
      case 'penalty':
        from = new THREE.Vector3(dir * (HALF_L - 11), 0.55, 0);
        break;
      case 'freeKick':
        from = new THREE.Vector3(dir * (HALF_L - 25), 0.55, lane * 24);
        break;
      case 'chatShot':
        from = new THREE.Vector3(dir * (HALF_L - 30), 0.55, lane * 26);
        break;
      case 'header':
        from = new THREE.Vector3(dir * (HALF_L - 8), 2.9, lane * 9);
        corner = new THREE.Vector3(dir * (HALF_L - 0.5), 0.55, (lane >= 0 ? 1 : -1) * (HALF_W - 0.5));
        break;
      default:
        from = new THREE.Vector3(dir * (HALF_L - 20), 0.55, lane * 22);
    }
    let target: THREE.Vector3;
    if (a.outcome === 'goal') target = new THREE.Vector3(goalX, 0.6 + Math.abs(lane) * 2.6, lane * 5.6);
    else if (a.outcome === 'save') target = new THREE.Vector3(dir * (HALF_L - 2.2), 1 + Math.abs(lane) * 1.6, lane * 5);
    else if (lane > 0.2) target = new THREE.Vector3(goalX + dir * 6, 4.5, lane * 4); // over the bar
    else target = new THREE.Vector3(goalX + dir * 4, 0.8, (lane >= 0 ? 1 : -1) * (GOAL_HALF + 2 + Math.abs(lane) * 4)); // wide
    const arc = { shot: 1.6, hardShot: 0.9, penalty: 0.7, freeKick: 4.2, star: 2.2, attack: 1.4, chatShot: 2.4, header: 0.6 }[a.kind];
    return { data: a, start, dir, from, target, corner, arc, curve: a.kind === 'freeKick' ? (lane >= 0 ? -3.5 : 3.5) : 0 };
  }

  /** Where each player wants to be: the team shape follows the ball, attackers push up, defenders press. */
  function movePlayers(now: number, dt: number) {
    const k = 1 - Math.exp(-dt / 450);
    const bx = ball.position.x;
    const bz = ball.position.z;
    for (const team of TEAMS) {
      const dir = team === 'red' ? 1 : -1;
      const list = players[team];
      const attacking = flight?.data.team === team;
      const defending = !!flight && !attacking;
      let shift = clamp(bx * 0.35, -12, 12);
      if (attacking) shift += dir * 10;
      if (defending) shift -= dir * 4;
      // the two outfield players closest to the ball press it while defending
      const pressers = new Set<number>();
      if (defending) {
        const order = list.map((p, i) => ({ i, d: p.pos.distanceToSquared(ball.position) })).filter((o) => o.i > 0);
        order.sort((a, b) => a.d - b.d).slice(0, 2).forEach((o) => pressers.add(o.i));
      }
      list.forEach((p, i) => {
        const [hx, hz] = home[team][i];
        const jog = Math.sin(now / 700 + i * 1.7) * 1.2;
        let tx: number;
        let tz: number;
        if (i === 0) {
          tx = hx + shift * 0.08;
          tz = clamp(bz * 0.25, -GOAL_HALF, GOAL_HALF);
        } else {
          tx = hx + shift + jog;
          tz = hz + (bz - hz) * 0.15 + Math.cos(now / 800 + i) * 1.2;
          if (attacking && i >= list.length - 3) tx += dir * 6; // forwards make runs
          if (pressers.has(i)) {
            tx += (bx - tx) * 0.6;
            tz += (bz - tz) * 0.6;
          }
        }
        const target = new THREE.Vector3(clamp(tx, -HALF_L + 1, HALF_L - 1), 0, clamp(tz, -HALF_W + 1, HALF_W - 1));
        const before = p.pos.clone();
        p.pos.lerp(target, k);
        const moved = p.pos.clone().sub(before);
        const speed = moved.length() / Math.max(1, dt);
        p.group.position.set(p.pos.x, Math.abs(Math.sin(now / 140 + i)) * Math.min(0.35, speed * 40), p.pos.z);
        if (moved.lengthSq() > 1e-6) p.group.rotation.y = Math.atan2(moved.x, moved.z);
        p.group.rotation.x = 0;
      });
    }
  }

  function animate(now: number, dt: number) {
    movePlayers(now, dt);

    if (flight) {
      const f = flight;
      const p = clamp01((now - f.start) / f.data.durationMs);
      const list = players[f.data.team];
      const striker = list[list.length - 1];
      const run = ease(clamp01(p / 0.55));
      // the striker runs onto the ball (overrides the formation movement)
      const sx = striker.pos.x + (f.from.x - f.dir * 1.3 - striker.pos.x) * run;
      const sz = striker.pos.z + (f.from.z - striker.pos.z) * run;
      const jump = f.data.kind === 'header' ? Math.max(0, Math.sin(clamp01((p - 0.42) / 0.25) * Math.PI)) * 1.6 : 0;
      striker.group.position.set(sx, jump, sz);
      const shot = ease(clamp01((p - 0.55) / 0.17));
      if (p < 0.55) {
        if (f.corner) {
          // corner cross: ball curls in from the flag to the striker's head
          const c = ease(clamp01(p / 0.55));
          ball.position.lerpVectors(f.corner, f.from, c);
          ball.position.y += 4 * 7 * c * (1 - c);
        } else {
          ball.position.set(sx + f.dir * 1.1, 0.55, sz);
        }
      } else {
        ball.position.lerpVectors(f.from, f.target, shot);
        ball.position.y += 4 * f.arc * shot * (1 - shot);
        ball.position.z += Math.sin(shot * Math.PI) * f.curve;
      }
      ball.rotation.z -= dt * 0.02 * f.dir;
      // the opposing keeper dives (towards the ball on a save, the wrong way otherwise)
      const opp: TeamId = f.data.team === 'red' ? 'blue' : 'red';
      const keeper = players[opp][0];
      const diveZ = f.data.outcome === 'save' ? f.target.z : f.target.z > 0 ? -3 : 3;
      keeper.group.position.z = keeper.pos.z + (diveZ - keeper.pos.z) * shot;
      keeper.group.rotation.x = -Math.sign(diveZ || 1) * 1.1 * shot;
      if (p >= 1) flight = null;
    } else {
      const k = Math.min(1, dt / 400);
      ball.position.x -= ball.position.x * k;
      ball.position.z -= ball.position.z * k;
      ball.position.y += (0.55 - ball.position.y) * Math.min(1, dt / 200);
    }

    // name tags follow their characters; during an action the striker shows the shooter
    for (const team of TEAMS) {
      const list = players[team];
      list.forEach((p, i) => {
        let user = lineups[team][i] ?? null;
        if (flight && flight.data.team === team && i === list.length - 1) user = flight.data.user ?? crowdUser(team);
        p.label.show(user);
        p.label.sprite.position.set(p.group.position.x, LABEL_HEIGHT + p.group.position.y, p.group.position.z);
      });
    }

    for (const team of TEAMS) {
      const since = now - waveStart[team];
      for (const fan of fans[team].values()) {
        const phase = since / 120 - (fan.sprite.position.x + HALF_L) / 6;
        fan.sprite.position.y = since < 1600 && phase > 0 && phase < Math.PI ? fan.baseY + Math.sin(phase) * 1.4 : fan.baseY;
      }
    }

    for (let i = transient.length - 1; i >= 0; i--) {
      const t = transient[i];
      if (now > t.until) {
        scene.remove(t.obj);
        disposeTree(t.obj);
        transient.splice(i, 1);
      } else {
        t.update(now);
      }
    }

    if (netFlash) {
      const on = now < netFlash.until;
      const conceding: TeamId = netFlash.scorer === 'red' ? 'blue' : 'red';
      netMats[conceding].color.setHex(on && Math.floor(now / 120) % 2 ? teamColor[netFlash.scorer] : 0xffffff);
      if (!on) netFlash = null;
    }

    // broadcast camera that pushes in toward the attacked goal during an action
    const wantPos = BASE_CAM.clone();
    const wantLook = BASE_LOOK.clone();
    wantPos.x += Math.sin(now / 5000) * 3;
    if (flight) {
      const d = flight.dir;
      const close = flight.data.kind === 'freeKick' || flight.data.kind === 'penalty' || flight.data.kind === 'header';
      wantPos.set(d * (close ? 22 : 13), close ? 38 : 52, close ? 52 : 68);
      wantLook.set(d * (close ? 38 : 24), 0, close ? 0 : 2);
    }
    const k = Math.min(1, dt / 650);
    camera.position.lerp(wantPos, k);
    look.lerp(wantLook, k);
    if (now < shakeUntil) camera.position.add(new THREE.Vector3((Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8, 0));
    camera.lookAt(look);
  }

  return {
    canvas: renderer.domElement,

    setTeamColors(colors) {
      for (const team of TEAMS) {
        if (teamColor[team] === colors[team]) continue;
        teamColor[team] = colors[team];
        players[team].forEach((p, i) => i > 0 && p.shirt.color.setHex(colors[team]));
        boardMats[team].color.setHex(colors[team]);
      }
    },

    setStand(team, users) {
      const map = fans[team];
      const ids = new Set(users.map((u) => u.userId));
      for (const [id, f] of map) {
        if (ids.has(id)) continue;
        removeFan(f);
        map.delete(id);
      }
      users.forEach((u, i) => {
        let f = map.get(u.userId);
        if (!f) {
          const { canvas, loaded } = shell.avatarCanvas(u, 128);
          const texture = new THREE.CanvasTexture(canvas);
          texture.colorSpace = THREE.SRGBColorSpace;
          void loaded.then((ok) => {
            if (ok) texture.needsUpdate = true;
          });
          const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture }));
          sprite.scale.setScalar(3.4);
          scene.add(sprite);
          f = { sprite, texture, baseY: 0 };
          map.set(u.userId, f);
        }
        const pos = seat(team, i);
        f.sprite.position.set(pos.x, pos.y, pos.z);
        f.baseY = pos.y;
      });
    },

    setLineup(team, lineup) {
      if (lineup.length >= 5 && lineup.length !== players[team].length) buildTeam(team, lineup.length);
      lineups[team] = lineup;
    },

    playAction(a, elapsedMs) {
      if (flight?.data.id === a.id) return;
      flight = flightFor(a, performance.now() - elapsedMs);
    },

    clearAction() {
      flight = null;
    },

    wave(team) {
      waveStart[team] = performance.now();
    },

    flag(team) {
      const group = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 6, 6), new THREE.MeshStandardMaterial({ color: 0xdddddd }));
      pole.position.y = 3;
      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(4, 2.6), new THREE.MeshStandardMaterial({ color: teamColor[team], side: THREE.DoubleSide }));
      cloth.position.set(2, 4.7, 0);
      group.add(pole, cloth);
      const s = seat(team, STAND_COLS * 2 + Math.floor(Math.random() * STAND_COLS));
      group.position.set(s.x, s.y - 1, s.z);
      scene.add(group);
      transient.push({ obj: group, until: performance.now() + 3000, update: (now) => (group.rotation.y = Math.sin(now / 150) * 0.5) });
    },

    bus(team) {
      const group = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(10, 3.4, 3.2), new THREE.MeshStandardMaterial({ color: teamColor[team] }));
      body.position.y = 2.3;
      body.castShadow = true;
      const glass = new THREE.Mesh(new THREE.BoxGeometry(9, 1.2, 3.3), new THREE.MeshStandardMaterial({ color: 0xe3f2fd, emissive: 0x335577 }));
      glass.position.y = 3;
      group.add(body, glass);
      for (const x of [-3.2, 3.2]) {
        for (const z of [-1.6, 1.6]) {
          const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.4, 14), new THREE.MeshStandardMaterial({ color: 0x222222 }));
          wheel.rotation.x = Math.PI / 2;
          wheel.position.set(x, 0.7, z);
          group.add(wheel);
        }
      }
      const start = performance.now();
      group.position.set(-90, 0, STAND_SIDE[team] * (HALF_W + 16));
      scene.add(group);
      transient.push({ obj: group, until: start + 4000, update: (now) => (group.position.x = -90 + ((now - start) / 4000) * 180) });
    },

    goal(team) {
      shakeUntil = performance.now() + 600;
      netFlash = { scorer: team, until: performance.now() + 1500 };
    },

    render(now, dt) {
      // follow the overlay's pixel ratio so a large/HiDPI source stays sharp
      const pr = shell.pixelRatio();
      if (pr !== renderer.getPixelRatio()) renderer.setPixelRatio(pr);
      animate(now, dt);
      renderer.render(scene, camera);
    },

    dispose() {
      for (const team of TEAMS) {
        for (const f of fans[team].values()) removeFan(f);
        fans[team].clear();
        for (const p of players[team]) {
          p.shirt.dispose();
          p.label.dispose();
        }
      }
      for (const t of transient) disposeTree(t.obj);
      transient.length = 0;
      labels.dispose();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
