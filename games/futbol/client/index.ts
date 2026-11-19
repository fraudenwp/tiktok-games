import { Container, Graphics, Text, type Application, type Ticker } from 'pixi.js';
import type { LiveUser } from '@canli/core';
import type { GameRenderer, OverlayShell } from '@canli/core/client';
import type { TeamId } from '../server/config';
import type { FutbolView, MatchResult } from '../server/engine';
import { createRulesStrip } from '../../shared/rules';
import { createScene3D, type Scene3D } from './scene3d';

// Layout (1080x1920). The 3D pitch fills BAND; the Pixi HUD sits on top. TikTok covers the right
// ~140px and the bottom 25%, so everything critical stays in x < 940 and y < 1440.
const BAND = { x: 0, y: 330, w: 1080, h: 920 };
/** How far the 3D view is shifted left (px) so the action stays clear of TikTok's right-hand buttons. */
const SAFE_RIGHT = 90;
const CX = 470;
const CY = BAND.y + BAND.h / 2;
const SPOT_SCALE = 0.62;
const TEAMS: TeamId[] = ['red', 'blue'];
const KIND_LABEL: Record<string, string> = {
  shot: 'ŞUT',
  hardShot: 'SERT ŞUT',
  penalty: 'PENALTI',
  freeKick: 'FRİKİK',
  star: 'YILDIZ',
  attack: 'TARAFTAR ATAĞI',
  chatShot: 'YORUM ŞUTU',
  header: 'KAFA VURUŞU',
};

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
  let scene: Scene3D | null = null;
  let removeUnderlay: (() => void) | null = null;
  let view: FutbolView | null = null;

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
  const roles = {} as Record<TeamId, { captain: RoleSlot; keeper: RoleSlot; star: RoleSlot }>;
  const queueText = txt(26);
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
  // bottom edge of the pitch, just above the roles row
  const rules = createRulesStrip({ x: 30, y: BAND.y + BAND.h - 54, w: 880, h: 46 });

  const teamColor = (t: TeamId) => hex(view?.teams[t].color ?? (t === 'red' ? '#e53935' : '#1e88e5'));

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
      .fill({ color: 0x000000, alpha: 0.65 })
      .stroke({ width: 6, color });
    setText(spotTitle, title);
    setText(spotName, user?.nickname.slice(0, 18) ?? '');
    spotUntil = performance.now() + ms;
    spot.scale.set(SPOT_SCALE * 0.6);
  }

  function confetti(color: number) {
    for (let i = 0; i < 60; i++) {
      const g = new Graphics().rect(-6, -3, 12, 6).fill({ color: i % 3 ? color : 0xffeb3b });
      g.position.set(CX + (Math.random() - 0.5) * 300, CY - 100);
      root.addChild(g);
      particles.push({ g, vx: (Math.random() - 0.5) * 0.9, vy: -0.6 - Math.random() * 0.8, life: 1800 });
    }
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
    const now = performance.now();
    const dt = t.deltaMS;
    scene?.render(now, dt);
    rules.update(now);

    const spotOn = now < spotUntil;
    spot.alpha += ((spotOn ? 1 : 0) - spot.alpha) * Math.min(1, dt / 120);
    spot.scale.set(spot.scale.x + (SPOT_SCALE - spot.scale.x) * Math.min(1, dt / 100));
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

      scene = createScene3D(shell, BAND.w, BAND.h, SAFE_RIGHT);
      removeUnderlay = shell.underlay(scene.canvas, BAND);

      // HUD background outside the 3D band (the band itself stays see-through)
      const bg = new Graphics()
        .rect(0, 0, 1080, BAND.y)
        .fill({ color: 0x0d2a17 })
        .rect(0, BAND.y + BAND.h, 1080, 1920 - BAND.y - BAND.h)
        .fill({ color: 0x0d2a17 });
      const board = new Graphics().roundRect(30, 150, 880, 140, 30).fill({ color: 0x000000, alpha: 0.75 });
      root.addChild(bg, board, sbStripes);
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

      // roles row (below the 3D band): red on the left half, blue on the right half
      for (const team of TEAMS) {
        const baseX = team === 'red' ? 50 : 490;
        roles[team] = { captain: makeRoleSlot('KAPTAN', 62), keeper: makeRoleSlot('KALECİ', 62), star: makeRoleSlot('★ YILDIZ', 74) };
        roles[team].captain.root.position.set(baseX, 1276);
        roles[team].keeper.root.position.set(baseX + 120, 1276);
        roles[team].star.root.position.set(baseX + 250, 1266);
        root.addChild(roles[team].captain.root, roles[team].keeper.root, roles[team].star.root);
      }

      queueText.position.set(40, BAND.y + 14);
      root.addChild(queueText);

      bannerText.anchor.set(0.5);
      banner.addChild(bannerBg, bannerText);
      banner.position.set(CX, CY);
      banner.visible = false;
      spotTitle.anchor.set(0.5, 0);
      spotName.anchor.set(0.5, 0);
      spotName.position.set(0, 64);
      spot.addChild(spotBg, spotAvatar, spotTitle, spotName);
      // top of the band (over the far stand) so the 3D shot itself stays visible
      spot.position.set(CX, BAND.y + 165);
      spot.alpha = 0;
      goalText.text = 'GOOOL!';
      goalText.anchor.set(0.5);
      goalText.position.set(CX, CY - 40);
      goalText.visible = false;
      endScreen.visible = false;
      root.addChild(rules.view, banner, spot, goalText, endScreen);

      app.ticker.add(onTick);
    },

    onSnapshot(v) {
      view = v;
      rules.setLines(v.rules ?? []);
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

      scene?.setTeamColors({ red: hex(red.color), blue: hex(blue.color) });
      for (const team of TEAMS) {
        scene?.setStand(team, v.teams[team].stand);
        scene?.setLineup(team, v.teams[team].lineup ?? []);
        updateRole(roles[team].captain, v.teams[team].captain, 62);
        updateRole(roles[team].keeper, v.teams[team].keeper, 62);
        updateRole(roles[team].star, v.teams[team].star, 74);
      }
      if (v.current) scene?.playAction(v.current, v.current.elapsedMs);

      setText(queueText, v.queue.length ? `Sırada ${v.queue.length} aksiyon` : '');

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
      const team = p.team ?? (Math.random() < 0.5 ? 'red' : 'blue');
      switch (fx) {
        case 'action':
          showSpot(p.user ?? null, KIND_LABEL[p.kind ?? ''] ?? 'ŞUT', color, 1400);
          break;
        case 'goal':
          goalUntil = performance.now() + 2200;
          goalText.style.fill = color;
          confetti(color);
          scene?.goal(team);
          if (p.user) showSpot(p.user, 'GOL ATTI!', color, 2200);
          break;
        case 'save':
          showSpot(p.keeper ?? null, 'KURTARIŞ!', color, 1800);
          break;
        case 'star':
          showSpot(p.user ?? null, '★ YILDIZ TRANSFER', 0xffd740, 2500);
          break;
        case 'wave':
          if (p.team) scene?.wave(p.team);
          break;
        case 'flag':
          scene?.flag(team);
          break;
        case 'bus':
          scene?.bus(team);
          break;
        case 'kickoff':
          scene?.clearAction();
          break;
      }
    },

    unmount() {
      app?.ticker.remove(onTick);
      removeUnderlay?.();
      scene?.dispose();
      scene = null;
      root?.destroy({ children: true });
      particles.length = 0;
    },
  };
}
