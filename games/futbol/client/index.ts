import { Container, Graphics, Text, type Application, type Ticker } from 'pixi.js';
import type { LiveUser } from '@canli/core';
import type { GameRenderer, OverlayShell } from '@canli/core/client';
import type { TeamId } from '../server/config';
import type { ActiveAction, FutbolView, MatchResult } from '../server/engine';

// Layout (1080x1920). TikTok covers the right ~140px and bottom 25%, so everything critical stays in x<940, y<1440.
const PITCH = { x: 30, y: 480, w: 880, h: 570 };
const CX = PITCH.x + PITCH.w / 2;
const CY = PITCH.y + PITCH.h / 2;
const STAND_Y: Record<TeamId, number> = { red: 340, blue: 1060 };
const STAND_AVATAR = 54;
const STAND_COLS = 14;
const GOAL_HALF = 70;
const TEAMS: TeamId[] = ['red', 'blue'];
const KIND_LABEL: Record<string, string> = {
  shot: 'ŞUT',
  hardShot: 'SERT ŞUT',
  penalty: 'PENALTI',
  freeKick: 'FRİKİK',
  star: 'YILDIZ',
  attack: 'TARAFTAR ATAĞI',
};

const mirrorX = (x: number) => PITCH.x * 2 + PITCH.w - x;
// Red defends the left goal and attacks right. Index 0 = keeper, 4 = striker.
const RED_HOME = [
  [70, CY],
  [210, CY - 150],
  [210, CY + 150],
  [340, CY],
  [430, CY - 70],
];
const HOME: Record<TeamId, number[][]> = { red: RED_HOME, blue: RED_HOME.map(([x, y]) => [mirrorX(x), y]) };

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const hex = (color: string) => Number.parseInt(color.replace('#', ''), 16) || 0xffffff;

function txt(size: number, color = 0xffffff, extra: Record<string, unknown> = {}) {
  return new Text({
    text: '',
    style: { fill: color, fontSize: size, fontWeight: 'bold', fontFamily: 'Arial', stroke: { color: 0x000000, width: 4 }, ...extra },
  });
}

function setText(t: Text, value: string) {
  if (t.text !== value) t.text = value;
}

interface RoleSlot {
  root: Container;
  avatarHolder: Container;
  name: Text;
  userId: string | null;
}

interface TeamRoles {
  captain: RoleSlot;
  keeper: RoleSlot;
  star: RoleSlot;
}

interface Particle {
  g: Graphics;
  vx: number;
  vy: number;
  life: number;
}

export function createRenderer(): GameRenderer<FutbolView> {
  let app: Application | undefined;
  let shell: OverlayShell;
  let root: Container;
  let view: FutbolView | null = null;

  // scoreboard
  const sb = {
    redName: txt(40),
    blueName: txt(40),
    score: txt(76),
    clock: txt(30, 0xffd740),
    redFans: txt(22, 0xcfd8dc),
    blueFans: txt(22, 0xcfd8dc),
  };
  const sbStripes = new Graphics();
  const bars = new Graphics();
  const barLabel = txt(20);
  // pitch actors
  const players: Record<TeamId, Graphics[]> = { red: [], blue: [] };
  const ball = new Graphics().circle(0, 0, 11).fill({ color: 0xffffff }).stroke({ width: 2, color: 0x222222 });
  const ballPos = { x: CX, y: CY };
  let action: { data: ActiveAction; start: number; target: { x: number; y: number }; shootFrom: { x: number; y: number } } | null = null;
  // stands
  const standLayer: Record<TeamId, Container> = { red: new Container(), blue: new Container() };
  const standAvatars: Record<TeamId, Map<string, Container>> = { red: new Map(), blue: new Map() };
  const standBaseY = new Map<Container, number>();
  const standBg: Record<TeamId, Graphics> = { red: new Graphics(), blue: new Graphics() };
  const waveStart: Record<TeamId, number> = { red: -1e9, blue: -1e9 };
  const flags: { g: Graphics; until: number }[] = [];
  const buses: { c: Container; until: number; start: number }[] = [];
  // roles
  const roles = {} as Record<TeamId, TeamRoles>;
  // overlays
  const queueText = txt(24);
  const banner = new Container();
  const bannerBg = new Graphics();
  const bannerText = txt(64, 0xffd740);
  const spot = new Container();
  const spotBg = new Graphics();
  const spotAvatar = new Container();
  const spotTitle = txt(54, 0xffd740);
  const spotName = txt(40);
  let spotUntil = 0;
  const goalText = txt(150, 0xffeb3b, { stroke: { color: 0x000000, width: 10 } });
  let goalUntil = 0;
  const particles: Particle[] = [];
  const endScreen = new Container();
  let endMatchNo = -1;

  const teamColor = (t: TeamId) => hex(view?.teams[t].color ?? (t === 'red' ? '#e53935' : '#1e88e5'));

  function drawPitch(g: Graphics) {
    const { x, y, w, h } = PITCH;
    for (let i = 0; i < 10; i++) g.rect(x + (w / 10) * i, y, w / 10, h).fill({ color: i % 2 ? 0x2e7d32 : 0x388e3c });
    const line = { width: 4, color: 0xffffff, alpha: 0.85 };
    g.rect(x, y, w, h).stroke(line);
    g.moveTo(CX, y).lineTo(CX, y + h).stroke(line);
    g.circle(CX, CY, 70).stroke(line);
    g.circle(CX, CY, 5).fill({ color: 0xffffff });
    for (const right of [false, true]) {
      g.rect(right ? x + w - 130 : x, CY - 150, 130, 300).stroke(line);
      g.rect(right ? x + w - 50 : x, CY - 80, 50, 160).stroke(line);
      g.rect(right ? x + w : x - 22, CY - GOAL_HALF, 22, GOAL_HALF * 2)
        .fill({ color: 0xffffff, alpha: 0.35 })
        .stroke({ width: 4, color: 0xffffff });
    }
  }

  function makeRoleSlot(label: string, size: number): RoleSlot {
    const r = new Container();
    const avatarHolder = new Container();
    const badge = txt(22, 0xffd740);
    badge.text = label;
    badge.anchor.set(0.5, 0);
    badge.position.set(size / 2, -28);
    const name = txt(22);
    name.anchor.set(0.5, 0);
    name.position.set(size / 2, size + 4);
    r.addChild(badge, avatarHolder, name);
    r.visible = false;
    return { root: r, avatarHolder, name, userId: null };
  }

  function updateRole(slot: RoleSlot, user: LiveUser | null, size: number) {
    if ((user?.userId ?? null) === slot.userId) return;
    slot.userId = user?.userId ?? null;
    slot.avatarHolder.removeChildren().forEach((c) => c.destroy({ children: true }));
    slot.root.visible = !!user;
    if (!user) return;
    slot.avatarHolder.addChild(shell.avatar(user, size));
    setText(slot.name, user.nickname.slice(0, 12));
  }

  function showSpot(user: LiveUser | null, title: string, color: number, ms: number) {
    spotAvatar.removeChildren().forEach((c) => c.destroy({ children: true }));
    if (user) {
      const av = shell.avatar(user, 170);
      av.position.set(-85, -175);
      spotAvatar.addChild(av);
    }
    spotBg
      .clear()
      .roundRect(-300, user ? -200 : -40, 600, user ? 330 : 170, 30)
      .fill({ color: 0x000000, alpha: 0.72 })
      .stroke({ width: 6, color });
    setText(spotTitle, title);
    setText(spotName, user?.nickname.slice(0, 18) ?? '');
    spotUntil = performance.now() + ms;
    spot.scale.set(0.6);
  }

  function confetti(color: number) {
    for (let i = 0; i < 60; i++) {
      const g = new Graphics().rect(-6, -3, 12, 6).fill({ color: i % 3 ? color : 0xffeb3b });
      g.position.set(CX + (Math.random() - 0.5) * 300, CY - 100);
      root.addChild(g);
      particles.push({ g, vx: (Math.random() - 0.5) * 0.9, vy: -0.6 - Math.random() * 0.8, life: 1800 });
    }
  }

  function syncStand(team: TeamId, stand: LiveUser[]) {
    const map = standAvatars[team];
    const keep = new Set(stand.map((u) => u.userId));
    for (const [id, c] of map) {
      if (keep.has(id)) continue;
      standBaseY.delete(c);
      c.destroy({ children: true });
      map.delete(id);
    }
    stand.forEach((u, i) => {
      let c = map.get(u.userId);
      if (!c) {
        c = shell.avatar(u, STAND_AVATAR);
        standLayer[team].addChild(c);
        map.set(u.userId, c);
      }
      const y = STAND_Y[team] + 10 + Math.floor(i / STAND_COLS) * 62;
      c.x = 40 + (i % STAND_COLS) * 62;
      standBaseY.set(c, y);
    });
  }

  function actionGeometry(a: ActiveAction) {
    const dir = a.team === 'red' ? 1 : -1;
    const goalX = a.team === 'red' ? PITCH.x + PITCH.w + 8 : PITCH.x - 8;
    const lane = ((a.id * 37) % 100) / 100 - 0.5; // deterministic per action
    const dist = a.kind === 'penalty' ? 330 : a.kind === 'freeKick' ? 230 : 280;
    const shootFrom = { x: CX + dir * dist, y: CY + (a.kind === 'penalty' ? 0 : lane * 160) };
    const keeper = HOME[a.team === 'red' ? 'blue' : 'red'][0];
    let target: { x: number; y: number };
    if (a.outcome === 'goal') target = { x: goalX, y: CY + lane * GOAL_HALF * 1.4 };
    else if (a.outcome === 'save') target = { x: keeper[0] - dir * 6, y: CY + lane * GOAL_HALF * 1.2 };
    else target = { x: goalX + dir * 20, y: CY + (lane >= 0 ? 1 : -1) * (GOAL_HALF + 40 + Math.abs(lane) * 60) };
    return { shootFrom, target };
  }

  function buildEndScreen(r: MatchResult, v: FutbolView) {
    endScreen.removeChildren().forEach((c) => c.destroy({ children: true }));
    const bg = new Graphics().roundRect(40, 330, 860, 1000, 40).fill({ color: 0x0b1220, alpha: 0.94 }).stroke({ width: 6, color: 0xffd740 });
    const title = txt(64, 0xffd740);
    title.text = 'MAÇ SONU';
    title.anchor.set(0.5, 0);
    title.position.set(CX, 360);
    const score = txt(90);
    score.text = `${r.teamNames.red} ${r.score.red} - ${r.score.blue} ${r.teamNames.blue}`;
    score.anchor.set(0.5, 0);
    score.position.set(CX, 440);
    if (score.width > 820) score.scale.set(820 / score.width);
    const winner = txt(48, r.winner ? teamColor(r.winner) : 0xffffff);
    winner.text = r.winner ? `🏆 ${r.teamNames[r.winner]} kazandı!` : '🤝 Berabere';
    winner.anchor.set(0.5, 0);
    winner.position.set(CX, 560);
    endScreen.addChild(bg, title, score, winner);

    const person = (label: string, user: LiveUser | null, detail: string, x: number, y: number) => {
      const t = txt(28, 0xffd740);
      t.text = label;
      t.anchor.set(0.5, 0);
      t.position.set(x, y);
      endScreen.addChild(t);
      if (!user) return;
      const av = shell.avatar(user, 120);
      av.position.set(x - 60, y + 40);
      const n = txt(28, 0xffffff, { align: 'center' });
      n.text = `${user.nickname.slice(0, 14)}\n${detail}`;
      n.anchor.set(0.5, 0);
      n.position.set(x, y + 168);
      endScreen.addChild(av, n);
    };
    person('MAÇIN ADAMI', r.manOfTheMatch?.user ?? null, r.manOfTheMatch ? `${r.manOfTheMatch.goals} gol` : '', 260, 650);
    person('EN BÜYÜK DESTEKÇİ', r.topSupporter?.user ?? null, r.topSupporter ? `${r.topSupporter.coins} coin` : '', 680, 650);
    person('KAPTAN', r.captains.red, r.teamNames.red, 260, 900);
    person('KAPTAN', r.captains.blue, r.teamNames.blue, 680, 900);

    const wins = v.board.dailyWins.map((e) => `${e.nickname} ${e.value}`).join('  ·  ') || '-';
    const scorers = v.board.dailyScorers.slice(0, 3).map((e, i) => `${i + 1}. ${e.nickname} (${e.value})`).join('  ') || '-';
    const board = txt(26, 0xffffff, { wordWrap: true, wordWrapWidth: 800, align: 'center' });
    board.text = `Günün galibiyetleri: ${wins}\nGünün golcüleri: ${scorers}`;
    board.anchor.set(0.5, 0);
    board.position.set(CX, 1180);
    endScreen.addChild(board);
  }

  const onTick = (t: Ticker) => {
    if (!view) return;
    const now = performance.now();
    const dt = t.deltaMS;

    // players: idle bob + action movement (striker runs, opposing keeper dives)
    const p = action ? clamp01((now - action.start) / action.data.durationMs) : 0;
    for (const team of TEAMS) {
      players[team].forEach((g, i) => {
        const [hx, hy] = HOME[team][i];
        let x = hx + Math.sin(now / 600 + i * 1.7) * 6;
        let y = hy + Math.cos(now / 700 + i) * 6;
        if (action) {
          const a = action.data;
          if (team === a.team && i === 4) {
            const run = ease(clamp01(p / 0.55));
            x = lerp(hx, action.shootFrom.x - (a.team === 'red' ? 20 : -20), run);
            y = lerp(hy, action.shootFrom.y, run);
          } else if (team !== a.team && i === 0) {
            const shot = ease(clamp01((p - 0.55) / 0.17));
            const diveY = a.outcome === 'save' ? action.target.y : hy + (action.target.y > CY ? -70 : 70);
            y = lerp(hy, diveY, shot);
          }
        }
        g.position.set(x, y);
      });
    }

    // ball
    if (action) {
      const a = action.data;
      if (p < 0.55) {
        const striker = players[a.team][4];
        ballPos.x = striker.x + (a.team === 'red' ? 22 : -22);
        ballPos.y = striker.y + 10;
      } else {
        const shot = ease(clamp01((p - 0.55) / 0.17));
        ballPos.x = lerp(action.shootFrom.x, action.target.x, shot);
        ballPos.y = lerp(action.shootFrom.y, action.target.y, shot);
      }
      // free kicks are slower (longer duration) and the ball "lifts" in flight
      ball.scale.set(a.kind === 'freeKick' && p > 0.55 && p < 0.72 ? 1.4 : 1);
      if (p >= 1) action = null;
    } else {
      ballPos.x += (CX - ballPos.x) * Math.min(1, dt / 300);
      ballPos.y += (CY - ballPos.y) * Math.min(1, dt / 300);
      ball.scale.set(1);
    }
    ball.position.set(ballPos.x, ballPos.y);

    // stand wave
    for (const team of TEAMS) {
      const since = now - waveStart[team];
      for (const c of standAvatars[team].values()) {
        const baseY = standBaseY.get(c) ?? c.y;
        const phase = since / 120 - c.x / 60;
        c.y = since < 1500 && phase > 0 && phase < Math.PI ? baseY - Math.sin(phase) * 22 : baseY;
      }
    }

    // flags and buses
    for (let i = flags.length - 1; i >= 0; i--) {
      const f = flags[i];
      if (now > f.until) {
        f.g.destroy();
        flags.splice(i, 1);
      } else {
        f.g.skew.y = Math.sin(now / 90) * 0.25;
      }
    }
    for (let i = buses.length - 1; i >= 0; i--) {
      const b = buses[i];
      if (now > b.until) {
        b.c.destroy({ children: true });
        buses.splice(i, 1);
      } else {
        b.c.x = lerp(-260, 1000, (now - b.start) / (b.until - b.start));
      }
    }

    // spotlight, goal text, confetti
    const spotOn = now < spotUntil;
    spot.alpha += ((spotOn ? 1 : 0) - spot.alpha) * Math.min(1, dt / 120);
    spot.scale.set(spot.scale.x + (1 - spot.scale.x) * Math.min(1, dt / 100));
    spot.visible = spot.alpha > 0.02;
    const goalOn = now < goalUntil;
    goalText.visible = goalOn;
    if (goalOn) goalText.scale.set(1 + Math.sin(now / 80) * 0.06);
    for (let i = particles.length - 1; i >= 0; i--) {
      const q = particles[i];
      q.life -= dt;
      q.vy += 0.0015 * dt;
      q.g.x += q.vx * dt;
      q.g.y += q.vy * dt;
      q.g.rotation += 0.01 * dt;
      if (q.life <= 0) {
        q.g.destroy();
        particles.splice(i, 1);
      }
    }
  };

  return {
    mount(a, s) {
      app = a;
      shell = s;
      root = new Container();
      shell.root.addChild(root);

      const bg = new Graphics().rect(0, 0, 1080, 1920).fill({ color: 0x0d2a17 });
      const pitch = new Graphics();
      drawPitch(pitch);
      root.addChild(bg, standBg.red, standBg.blue, standLayer.red, standLayer.blue, pitch);

      // scoreboard
      const board = new Graphics().roundRect(30, 150, 880, 140, 30).fill({ color: 0x000000, alpha: 0.75 });
      root.addChild(board, sbStripes);
      sb.redName.anchor.set(0, 0.5);
      sb.redName.position.set(70, 195);
      sb.blueName.anchor.set(1, 0.5);
      sb.blueName.position.set(870, 195);
      sb.redFans.position.set(70, 232);
      sb.blueFans.anchor.set(1, 0);
      sb.blueFans.position.set(870, 232);
      sb.score.anchor.set(0.5, 0.5);
      sb.score.position.set(CX, 200);
      sb.clock.anchor.set(0.5, 0);
      sb.clock.position.set(CX, 244);
      barLabel.text = 'BASKI';
      barLabel.anchor.set(0.5, 0.5);
      barLabel.position.set(CX, 313);
      root.addChild(sb.redName, sb.blueName, sb.redFans, sb.blueFans, sb.score, sb.clock, bars, barLabel);

      for (const team of TEAMS) {
        for (let i = 0; i < 5; i++) {
          const g = new Graphics();
          players[team].push(g);
          root.addChild(g);
        }
      }
      root.addChild(ball);

      // roles row (y 1200-1340): red on the left half, blue on the right half
      for (const team of TEAMS) {
        const baseX = team === 'red' ? 50 : 490;
        roles[team] = { captain: makeRoleSlot('KAPTAN', 84), keeper: makeRoleSlot('KALECİ', 84), star: makeRoleSlot('★ YILDIZ', 110) };
        roles[team].captain.root.position.set(baseX, 1228);
        roles[team].keeper.root.position.set(baseX + 130, 1228);
        roles[team].star.root.position.set(baseX + 270, 1216);
        root.addChild(roles[team].captain.root, roles[team].keeper.root, roles[team].star.root);
      }

      queueText.position.set(PITCH.x + 16, PITCH.y + 12);
      root.addChild(queueText);

      bannerText.anchor.set(0.5);
      banner.addChild(bannerBg, bannerText);
      banner.position.set(CX, CY);
      banner.visible = false;
      spotTitle.anchor.set(0.5, 0);
      spotName.anchor.set(0.5, 0);
      spotName.position.set(0, 64);
      spot.addChild(spotBg, spotAvatar, spotTitle, spotName);
      spot.position.set(CX, CY);
      spot.alpha = 0;
      goalText.text = 'GOOOL!';
      goalText.anchor.set(0.5);
      goalText.position.set(CX, CY - 40);
      goalText.visible = false;
      endScreen.visible = false;
      root.addChild(banner, spot, goalText, endScreen);

      app.ticker.add(onTick);
    },

    onSnapshot(v) {
      view = v;
      const red = v.teams.red;
      const blue = v.teams.blue;
      setText(sb.redName, red.name);
      setText(sb.blueName, blue.name);
      setText(sb.redFans, `👥 ${red.fans}`);
      setText(sb.blueFans, `${blue.fans} 👥`);
      setText(sb.score, `${red.score} - ${blue.score}`);
      const clock = v.phase === 'ended' || v.phase === 'halftime' ? `${v.remainingSec} sn` : v.clock;
      setText(sb.clock, `${v.phaseLabel} · ${clock}`);

      sbStripes
        .clear()
        .roundRect(30, 150, 22, 140, 11)
        .fill({ color: hex(red.color) })
        .roundRect(888, 150, 22, 140, 11)
        .fill({ color: hex(blue.color) });
      bars
        .clear()
        .roundRect(30, 300, 420, 26, 13)
        .fill({ color: 0x000000, alpha: 0.5 })
        .roundRect(490, 300, 420, 26, 13)
        .fill({ color: 0x000000, alpha: 0.5 });
      if (red.bar > 0.01) bars.roundRect(30, 300, 420 * Math.min(1, red.bar), 26, 13).fill({ color: hex(red.color) });
      if (blue.bar > 0.01) bars.roundRect(910 - 420 * Math.min(1, blue.bar), 300, 420 * Math.min(1, blue.bar), 26, 13).fill({ color: hex(blue.color) });

      for (const team of TEAMS) {
        const color = hex(v.teams[team].color);
        standBg[team].clear().roundRect(30, STAND_Y[team], 880, 130, 20).fill({ color, alpha: 0.18 }).stroke({ width: 2, color, alpha: 0.6 });
        players[team].forEach((g, i) => {
          g.clear()
            .circle(0, 0, i === 0 ? 19 : 17)
            .fill({ color: i === 0 ? 0xfdd835 : color })
            .stroke({ width: 3, color: 0xffffff });
        });
        syncStand(team, v.teams[team].stand);
        updateRole(roles[team].captain, v.teams[team].captain, 84);
        updateRole(roles[team].keeper, v.teams[team].keeper, 84);
        updateRole(roles[team].star, v.teams[team].star, 110);
      }

      setText(queueText, v.queue.length ? `Sırada ${v.queue.length} aksiyon` : '');

      // current action: animate locally, synced to the server's elapsed time
      if (v.current && action?.data.id !== v.current.id) {
        action = { data: v.current, start: performance.now() - v.current.elapsedMs, ...actionGeometry(v.current) };
      }

      const bannerMsg = v.paused
        ? 'DURAKLATILDI'
        : v.phase === 'halftime'
          ? `DEVRE ARASI · ${v.remainingSec}`
          : v.phase === 'golden_goal' && !v.current
            ? `ALTIN GOL · ${v.remainingSec}`
            : '';
      banner.visible = !!bannerMsg && v.phase !== 'ended';
      if (banner.visible && bannerText.text !== bannerMsg) {
        bannerText.text = bannerMsg;
        bannerBg
          .clear()
          .roundRect(-bannerText.width / 2 - 30, -60, bannerText.width + 60, 120, 30)
          .fill({ color: 0x000000, alpha: 0.7 });
      }

      endScreen.visible = v.phase === 'ended' && !!v.result;
      if (endScreen.visible && v.result && v.result.matchNo !== endMatchNo) {
        endMatchNo = v.result.matchNo;
        buildEndScreen(v.result, v);
      }
    },

    onFx(fx, payload) {
      const p = (payload ?? {}) as { team?: TeamId | null; user?: LiveUser | null; kind?: string; keeper?: LiveUser | null };
      const color = p.team ? teamColor(p.team) : 0xffffff;
      switch (fx) {
        case 'action':
          showSpot(p.user ?? null, KIND_LABEL[p.kind ?? ''] ?? 'ŞUT', color, 1600);
          break;
        case 'goal':
          goalUntil = performance.now() + 2200;
          goalText.style.fill = color;
          confetti(color);
          if (p.user) showSpot(p.user, 'GOL ATTI!', color, 2200);
          break;
        case 'save':
          showSpot(p.keeper ?? null, 'KURTARIŞ!', color, 1800);
          break;
        case 'star':
          showSpot(p.user ?? null, '★ YILDIZ TRANSFER', 0xffd740, 2500);
          break;
        case 'wave':
          if (p.team) waveStart[p.team] = performance.now();
          break;
        case 'flag': {
          const team = p.team ?? (Math.random() < 0.5 ? 'red' : 'blue');
          const g = new Graphics().rect(0, 0, 4, 70).fill({ color: 0xdddddd }).rect(4, 0, 54, 36).fill({ color: teamColor(team) });
          g.position.set(60 + Math.random() * 760, STAND_Y[team] - 10);
          root.addChild(g);
          flags.push({ g, until: performance.now() + 3000 });
          break;
        }
        case 'bus': {
          const team = p.team ?? 'red';
          const c = new Container();
          const body = new Graphics()
            .roundRect(0, 0, 220, 70, 14)
            .fill({ color: teamColor(team) })
            .stroke({ width: 3, color: 0xffffff })
            .circle(45, 72, 14)
            .fill({ color: 0x222222 })
            .circle(175, 72, 14)
            .fill({ color: 0x222222 });
          for (let i = 0; i < 4; i++) body.rect(18 + i * 48, 12, 36, 26).fill({ color: 0xe3f2fd });
          const label = txt(18);
          label.text = 'DEPLASMAN';
          label.position.set(60, 44);
          c.addChild(body, label);
          c.position.set(-260, STAND_Y[team] + 30);
          root.addChild(c);
          const start = performance.now();
          buses.push({ c, start, until: start + 3500 });
          break;
        }
        case 'kickoff':
          action = null;
          break;
      }
    },

    unmount() {
      app?.ticker.remove(onTick);
      root?.destroy({ children: true });
      particles.length = 0;
      flags.length = 0;
      buses.length = 0;
      standAvatars.red.clear();
      standAvatars.blue.clear();
      standBaseY.clear();
    },
  };
}
