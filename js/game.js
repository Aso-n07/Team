/* =========================================================
 * game.js — 게임 화면
 *  - 위에서 내려다보는 3레인 원근 복도 러너
 *  - 교수님은 항상 플레이어 바로 뒤(화면 아래)에서 추격
 *  - 장애물: 책 더미, 왕연필, 의자, 컴퓨터 책상, 출석 체크 현수막, 돌진하는 급식 카트
 *  - A+ 코인, 파워업(에너지 드링크: 무적 질주 / 공결서: 1회 방어)
 *  - 25초마다 교시가 바뀌며 아침 → 점심 → 노을 → 밤으로 조명 변화
 *  - 조작: ←/→ 레인 이동, ↑ 점프, ↓ 슬라이드 (모바일은 스와이프)
 *
 * 좌표계(월드, 단위 m): x = 좌우, y = 높이, z = 앞쪽 거리 (플레이어 z = 0)
 * ========================================================= */

const LANES = [-1.3, 0, 1.3];
const WALL_X = 2.4;
const CEIL_Y = 5.2;
const FAR_Z = 70;
const SPAWN_Z = 64;
const CAM = { h: 3.6, back: 3.0, pitch: 14 * Math.PI / 180 };
const COS_P = Math.cos(CAM.pitch), SIN_P = Math.sin(CAM.pitch);
const NEAR_Z = -CAM.back + 0.8;
const GRAVITY = 28;
const JUMP_V = 9;
const SLIDE_TIME = 0.65;
const DANGER_TIME = 6;
const BOOST_TIME = 5;
const STAGE_TIME = 25;
const CONTINUE_COST = 100;   // 이어하기에 필요한 A+
const CONTINUE_TIME = 8;     // 이어하기 선택 시간(초)
const SEG = 9;               // 벽 장식 한 구간 길이 (구간마다 양쪽에 교실 문)
const CHAR_H = 1.65;

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const $ = (id) => document.getElementById(id);
const player = loadPlayer();

let W = 0, H = 0, F0 = 1, F = 1, cy = 0, horizonY = 0, camX = 0, fovK = 1;

/* ---------- 유틸 ---------- */
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

function formatTime(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${(s % 60).toFixed(1).padStart(4, '0')}`;
}

const shadeCache = new Map();
function shade(hex, f) {
  const key = hex + f;
  if (shadeCache.has(key)) return shadeCache.get(key);
  if (hex[0] !== '#') return hex;
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (f > 0) { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; }
  else { r *= 1 + f; g *= 1 + f; b *= 1 + f; }
  const out = `rgb(${r | 0},${g | 0},${b | 0})`;
  shadeCache.set(key, out);
  return out;
}
function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/* ---------- 화면 크기 / 카메라 ---------- */
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  horizonY = H * 0.12;
  const feetY = H * (W < H ? 0.6 : 0.66);
  const a = Math.atan2(CAM.h, CAM.back);
  const tP = Math.tan(CAM.pitch);
  const fv = (feetY - horizonY) / (Math.tan(a - CAM.pitch) + tP);
  const d0 = CAM.back * COS_P + CAM.h * SIN_P;
  const fh = (W / 2) * d0 / 2.05;               // 세로 화면에서도 복도 폭이 보이게
  F0 = Math.min(fv, fh);
}
window.addEventListener('resize', resize);
resize();

function updateCamera() {
  F = F0 * fovK;
  cy = horizonY + F * Math.tan(CAM.pitch);
}

/* ---------- 갈림길 ----------
 * 복도가 Y자로 갈라짐: 가운데 레인은 벽(정면 충돌 = 잡힘), 왼쪽/오른쪽 레인으로 골라서 진행
 * 갈라진 두 복도는 처음엔 1레인 폭으로 좁다가 점점 넓어지며 서로 반대쪽으로 휘어 멀어짐
 * 화면에선 플레이어 기준으로 휜 정도(shift)를 계산해서 투영에 더함 (의사 3D) */
const FORK_DIV = 0.75;          // 가운데 벽 절반 폭
const FORK_NECK = [6, 20];      // 이 구간(u, m)에서 좁은 통로가 원래 폭으로 넓어짐
const FORK_K = 0.016, FORK_HOLD = 22, FORK_END = 40;
const FORK_LOCK = 13;           // 갈림길 통과 후 이만큼은 좁은 통로라 레인 이동 불가
const FORK_PLACES = [
  ['도서관', '체육관'], ['음악실', '과학실'], ['매점', '교무실'],
  ['미술실', '컴퓨터실'], ['급식실', '강당'], ['보건실', '운동장'],
];
function forkCurv(u) {
  if (u < 0 || u > FORK_END) return 0;
  if (u < FORK_HOLD) return FORK_K;
  return FORK_K * 0.5 * (1 + Math.cos(Math.PI * (u - FORK_HOLD) / (FORK_END - FORK_HOLD)));
}
// G(u): 갈라진 복도가 옆으로 벗어난 거리, G'(u): 기울기 (미리 적분해 둠)
const G_STEP = 0.1, G_MAX = 240;
const G_TAB = new Float32Array(G_MAX / G_STEP + 2);
const GD_TAB = new Float32Array(G_MAX / G_STEP + 2);
(() => {
  let g = 0, gd = 0;
  for (let i = 1; i < G_TAB.length; i++) {
    const u = i * G_STEP;
    const gd2 = gd + (forkCurv(u - G_STEP) + forkCurv(u)) * 0.5 * G_STEP;
    g += (gd + gd2) * 0.5 * G_STEP;
    gd = gd2;
    G_TAB[i] = g; GD_TAB[i] = gd;
  }
})();
function tabAt(tab, u) {
  if (u <= 0) return 0;
  const f = u / G_STEP, i = Math.floor(f);
  if (i >= tab.length - 1) return tab[tab.length - 1];
  return tab[i] + (tab[i + 1] - tab[i]) * (f - i);
}
function forkG(u) {
  if (u > G_MAX) return tabAt(G_TAB, G_MAX) + tabAt(GD_TAB, G_MAX) * (u - G_MAX);
  return tabAt(G_TAB, u);
}
const forkGd = (u) => tabAt(GD_TAB, Math.min(u, G_MAX));
const smooth01 = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
// 좁은 통로 벽 위치 (갈라진 복도 기준 좌표, b = -1 왼쪽 / 1 오른쪽)
function neckWalls(b, u) {
  const s = smooth01((u - FORK_NECK[0]) / (FORK_NECK[1] - FORK_NECK[0]));
  const inner = lerp(FORK_DIV - 1.3, -WALL_X, s);   // 가운데 벽 쪽
  const outer = lerp(WALL_X - 1.3, WALL_X, s);
  return b < 0 ? [-outer, -inner] : [inner, outer];
}

// 지금 그리는 복도 기준: b = 어느 갈래(0 = 갈림길 전/없음), ox = 옆으로 옮긴 거리
const PX = { b: 0, ox: 0 };
const FK = { on: false, up: 0, C: 0, Gp: 0, Gdp: 0 };
function setPX(b, ox) { PX.b = b; PX.ox = ox; }
function mainPX() { setPX(FK.C, 0); }
function buildShift() {
  const f = game.fork;
  FK.on = !!f;
  if (!f) { setPX(0, 0); return; }
  FK.up = game.dist - f.d;
  FK.C = f.chosen || 0;
  FK.Gp = forkG(FK.up);
  FK.Gdp = forkGd(FK.up);
  mainPX();
}
function shiftAt(z) {
  if (!FK.on) return 0;
  return PX.b * forkG(FK.up + z) - FK.C * (FK.Gp + FK.Gdp * z);
}
// 지금 플레이어가 달리는 길의 휨 (화면 기울기, 몸 기울기용)
function mainCurv(ahead) {
  const f = game.fork;
  return f && f.chosen ? f.chosen * forkCurv(game.dist + ahead - f.d) : 0;
}

function project(x, y, z) {
  x += PX.ox + shiftAt(z);
  const dy = y - CAM.h, dz = z + CAM.back;
  const depth = dz * COS_P - dy * SIN_P;
  if (depth < 0.08) return null;
  const up = dy * COS_P + dz * SIN_P;
  const s = F / depth;
  return { x: W / 2 + (x - camX) * s, y: cy - up * s, s };
}

/* ---------- 3D 그리기 도구 ---------- */
function fillPoly(pts, color, stroke) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
}
function face(points, color, stroke) {
  const pts = [];
  for (const [x, y, z] of points) {
    const p = project(x, y, z);
    if (!p) return;
    pts.push(p);
  }
  fillPoly(pts, color, stroke);
}
const EDGE = 'rgba(40,25,15,0.35)';

const R = {
  box(x0, x1, y0, y1, z0, z1, color) {
    if (camX < x0) face([[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], shade(color, -0.22), EDGE);
    if (camX > x1) face([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], shade(color, -0.22), EDGE);
    if (y1 < CAM.h) face([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], shade(color, 0.2), EDGE);
    face([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], color, EDGE);
  },
  poly(points, color) { face(points, color, EDGE); },
  text(str, x, y, z, size, color) {
    const p = project(x, y, z);
    if (!p) return;
    const px = size * p.s;
    if (px < 4) return;
    ctx.font = `${px}px "Jua", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(str, p.x, p.y);
  },
  glow(x, y, z, r, color) {
    const p = project(x, y, z);
    if (!p) return;
    const rad = r * p.s;
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = g;
    ctx.fillRect(p.x - rad, p.y - rad, rad * 2, rad * 2);
    ctx.restore();
  },
};
// 벽면(x 고정) 사각형 / 바닥·천장(y 고정) 사각형
// 긴 사각형은 잘게 나눠서 그려야 커브를 따라 자연스럽게 휨
function strips(z0, z1, color, fn) {
  z0 = Math.max(NEAR_Z, z0); z1 = Math.min(FAR_Z, z1);
  const overlap = color.startsWith('rgba') ? 0 : 0.03;
  for (let a = z0; a < z1;) {
    const b = Math.min(z1, a + clamp(1 + (a + CAM.back) * 0.12, 1, 6));
    fn(a, Math.min(z1, b + overlap));
    a = b;
  }
}
function wallRect(x, y0, y1, z0, z1, color) {
  strips(z0, z1, color, (a, b) => face([[x, y0, a], [x, y1, a], [x, y1, b], [x, y0, b]], color));
}
function flatRect(y, x0, x1, z0, z1, color) {
  strips(z0, z1, color, (a, b) => face([[x0, y, a], [x1, y, a], [x1, y, b], [x0, y, b]], color));
}

/* ---------- 시간대 (교시마다 변화) ---------- */
const ENVS = [
  { name: '아침', tint: '#ffffff', sun: 0.24, sunCol: [255, 244, 214], win: '#bfe6ff', light: 0.12, end: '#fff6d8' },
  { name: '점심', tint: '#fff4e2', sun: 0.32, sunCol: [255, 250, 230], win: '#9fd8ff', light: 0.1, end: '#ffffff' },
  { name: '노을', tint: '#ffbe8f', sun: 0.42, sunCol: [255, 160, 80], win: '#ff9a62', light: 0.35, end: '#ffb070' },
  { name: '밤', tint: '#5866a6', sun: 0, sunCol: [0, 0, 0], win: '#1a2350', light: 0.95, end: '#3a4a90' },
];
function mixEnv(a, b, t) {
  const mixHex = (h1, h2) => {
    const c1 = hexRgb(h1), c2 = hexRgb(h2);
    return `rgb(${c1.map((v, i) => Math.round(lerp(v, c2[i], t))).join(',')})`;
  };
  return {
    tint: mixHex(a.tint, b.tint),
    sun: lerp(a.sun, b.sun, t),
    sunCol: a.sunCol.map((v, i) => Math.round(lerp(v, b.sunCol[i], t))),
    win: mixHex(a.win, b.win),
    light: lerp(a.light, b.light, t),
    end: mixHex(a.end, b.end),
  };
}

/* ---------- 게임 상태 ---------- */
let game;

function newGame(skipReady) {
  game = {
    state: skipReady ? 'countdown' : 'ready',
    time: 0, dist: 0, speed: 11, slowTimer: 0,
    nextRow: 26, nextPower: 12,
    obstacles: [], pickups: [], particles: [], popups: [],
    countdown: 3.2, caughtTimer: 0, reason: '',
    coins: 0, coinsTotal: 0, continues: 0, invuln: 0, continueTimer: 0,
    boost: 0, shield: false, openDoors: new Set(), roll: 0,
    fork: null, nextForkD: 240, forks: 0,
    stage: 0, envFrom: ENVS[0], envTo: ENVS[0], envT: 1,
    shake: 0, flash: 0, t: 0,
    me: { lane: 1, prevLane: 1, x: 0, y: 0, vy: 0, slide: 0, stumble: 0, t: 0, air: false },
    prof: { x: 0, dist: 2.0, danger: 0, t: 0.3, talk: 0, talkText: '' },
  };
  camX = 0; fovK = 1;
  for (const id of ['over-overlay', 'pause-overlay', 'continue-overlay']) $(id).hidden = true;
  $('turn-sign').hidden = true;
  $('coins').parentElement.classList.remove('ready');
  $('ready-overlay').hidden = !!skipReady;
  Store.bestTime().then((b) => { $('hud-best').textContent = formatTime(b); }).catch(() => {});
  $('timer').textContent = formatTime(0);
  $('coins').textContent = '0';
  $('stage-label').textContent = '1교시';
  $('danger').classList.remove('on');
  $('warning').hidden = true;
  $('boost-fx').classList.remove('on');
  updatePowerHud();
  if (skipReady) startCountdown();
}

/* ---------- 시작 / 카운트다운 ---------- */
let lastCount = null;
function startFromReady() {
  Sound.init();
  $('ready-overlay').hidden = true;
  game.state = 'countdown';
  startCountdown();
}
function startCountdown() {
  lastCount = null;
  game.countdown = 3.2;
  $('countdown').hidden = false;
}
function updateCountdown(dt) {
  game.countdown -= dt;
  const n = Math.ceil(game.countdown - 0.2);
  const label = n > 0 ? String(n) : '도망쳐!';
  if (label !== lastCount) {
    lastCount = label;
    $('countdown').innerHTML = `<span>${label}</span>`;
    Sound.play(n > 0 ? 'beep' : 'go');
  }
  if (game.countdown <= 0) {
    $('countdown').hidden = true;
    game.state = 'play';
    Sound.music(true);
    say('거기 서!!', 2);
    setTimeout(() => $('controls-hint').classList.add('fade'), 5000);
  }
}

/* ---------- 생성 ---------- */
const LOW_HIGH = ['books', 'pencil', 'chair', 'banner'];
const ALL_TYPES = ['books', 'pencil', 'chair', 'banner', 'computer', 'computer'];

function laneClearAhead(lane) {
  return !game.obstacles.some((o) => o.lane === lane && o.z > -1);
}

function inForkZone(zAhead) {
  const f = game.fork;
  if (!f) return false;
  const u = game.dist + zAhead - f.d;
  return f.chosen ? u < 30 : u > -18;
}

function spawnRow() {
  const t = game.time, z = SPAWN_Z;
  if (inForkZone(z + 10)) { game.nextRow = game.dist + 3; return; }
  const lanes = [0, 1, 2].sort(() => Math.random() - 0.5);
  const used = [];

  // 돌진하는 급식 카트 (그 레인에 다른 장애물이 없을 때만)
  if (t > 14 && Math.random() < 0.2) {
    const lane = lanes.find(laneClearAhead);
    if (lane !== undefined) {
      game.obstacles.push({ type: 'cart', lane, z: z + 10, hit: false, warned: false });
      used.push(lane);
    }
  }

  // 문에서 튀어나오는 교수님 (이 줄에는 교수님만)
  if (!used.length && t > 8 && Math.random() < 0.22) {
    const side = Math.random() < 0.5 ? -1 : 1;
    const seg = Math.ceil((game.dist + z - 2.4) / SEG);
    const lane = side < 0 ? 0 : 2;
    game.obstacles.push({
      type: 'doorProf', lane, side, seg, z: seg * SEG + 2.4 - game.dist,
      x: side * (WALL_X - 0.45), out: false, outT: 0, hit: false,
      cross: t > 20 && Math.random() < 0.35,
      line: pick(['거기 학생!', '출석 부른다!', '내 수업이잖아!', '어딜 가!']),
    });
    used.push(lane);
  }

  if (!used.length) {
    const r = Math.random();
    let count = 1;
    if (t > 6 && r < 0.5) count = 2;
    if (t > 22 && r < 0.14) count = 3;
    for (let i = 0; i < count; i++) {
      const type = count === 3 ? pick(LOW_HIGH) : pick(ALL_TYPES);
      game.obstacles.push({ type, lane: lanes[i], z, hit: false });
      used.push(lanes[i]);
      // 낮은 장애물 위로 코인 아치
      if (OBSTACLES[type].kind === 'low' && Math.random() < 0.35) {
        for (let k = -3; k <= 3; k++) {
          const dz = k * 0.95;
          game.pickups.push({ kind: 'coin', lane: lanes[i], z: z + 0.3 + dz, y: 0.65 + 1.15 * (1 - (dz / 3.2) ** 2) });
        }
      }
    }
  }

  const free = [0, 1, 2].filter((l) => !used.includes(l));
  if (t >= game.nextPower && free.length) {
    // 파워업
    const lane = pick(free);
    game.pickups.push({ kind: Math.random() < 0.5 ? 'drink' : 'paper', lane, z: z - 4, y: 0.9 });
    game.nextPower = t + rand(14, 22);
  } else if (free.length && Math.random() < 0.7) {
    // 코인 줄
    const lane = pick(free);
    for (let k = 0; k < 6; k++) game.pickups.push({ kind: 'coin', lane, z: z - 7 + k * 1.3, y: 0.6 });
  }

  const gap = Math.max(10, 17 - t * 0.12) + rand(0, 6);
  game.nextRow = game.dist + gap;
}

/* ---------- 조작 ---------- */
function moveLane(dir) {
  const me = game.me;
  const f = game.fork;
  if (f && f.chosen && game.dist - f.d < FORK_LOCK) return;   // 좁은 통로
  const next = clamp(me.lane + dir, 0, 2);
  if (next !== me.lane) { me.prevLane = me.lane; me.lane = next; Sound.play('whoosh'); }
}
function jump() {
  const me = game.me;
  if (me.y <= 0.001) { me.vy = JUMP_V; me.slide = 0; me.air = true; Sound.play('jump'); }
}
function slide() {
  const me = game.me;
  if (me.y > 0.01) me.vy = -JUMP_V * 1.5;
  if (me.slide <= 0) Sound.play('slide');
  me.slide = SLIDE_TIME;
}

function onAnyStart() {
  if (game.state === 'ready') { startFromReady(); return true; }
  return false;
}

window.addEventListener('keydown', (e) => {
  const k = e.key;
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(k)) e.preventDefault();
  if (k === 'm' || k === 'M') { Sound.init(); toggleMute(); return; }
  if (game.state === 'continue') {
    if (k === 'Enter' || k === ' ') revive();
    else if (k === 'Escape') giveUp();
    return;
  }
  if (k === 'p' || k === 'P' || k === 'Escape') { togglePause(); return; }
  if (game.state === 'ready' && !e.repeat) { startFromReady(); return; }
  if (game.state === 'over' && (k === 'Enter' || k === ' ')) { newGame(true); return; }
  if (game.state !== 'play' || e.repeat) return;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') moveLane(-1);
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') moveLane(1);
  else if (k === 'ArrowUp' || k === 'w' || k === 'W' || k === ' ') jump();
  else if (k === 'ArrowDown' || k === 's' || k === 'S') slide();
});

let touchStart = null;
window.addEventListener('touchstart', (e) => {
  const t = e.changedTouches[0];
  touchStart = { x: t.clientX, y: t.clientY };
}, { passive: true });
window.addEventListener('touchend', (e) => {
  if (e.target.closest('button, a, .overlay')) return;
  if (onAnyStart()) return;
  if (!touchStart || game.state !== 'play') return;
  const t = e.changedTouches[0];
  const dx = t.clientX - touchStart.x, dy = t.clientY - touchStart.y;
  touchStart = null;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) { jump(); return; }
  if (Math.abs(dx) > Math.abs(dy)) moveLane(dx > 0 ? 1 : -1);
  else if (dy < 0) jump();
  else slide();
}, { passive: true });
$('ready-overlay').addEventListener('click', () => { if (game.state === 'ready') startFromReady(); });

function togglePause() {
  if (game.state === 'play') {
    game.state = 'paused';
    $('pause-overlay').hidden = false;
    $('btn-resume').focus();
    Sound.music(false);
  } else if (game.state === 'paused') {
    game.state = 'play';
    $('pause-overlay').hidden = true;
    Sound.music(true);
  }
}
function toggleMute() {
  const m = Sound.toggleMute();
  $('btn-mute').textContent = m ? '🔇' : '🔊';
}
$('btn-mute').textContent = Sound.isMuted() ? '🔇' : '🔊';
$('btn-mute').addEventListener('click', () => { Sound.init(); toggleMute(); });
$('btn-pause').addEventListener('click', togglePause);
$('btn-resume').addEventListener('click', togglePause);
$('btn-retry').addEventListener('click', () => newGame(true));
$('btn-continue').addEventListener('click', revive);
$('btn-giveup').addEventListener('click', giveUp);
window.addEventListener('blur', () => { if (game.state === 'play') togglePause(); });

/* ---------- 이펙트 ---------- */
function burst(x, y, z, n, kind, colors, power = 1) {
  for (let i = 0; i < n; i++) {
    game.particles.push({
      x, y, z, kind,
      vx: rand(-2.5, 2.5) * power, vy: rand(1.5, 5) * power, vz: rand(-1, 3) * power,
      rot: rand(0, 6), vr: rand(-8, 8),
      life: rand(0.6, 1.2),
      size: kind === 'spark' ? rand(0.05, 0.1) : rand(0.1, 0.22),
      color: pick(colors),
    });
  }
}
function popup(text, color = '#ffeb3b', size = 30) {
  game.popups.push({ text, color, size, life: 1.1 });
}
function say(text, time = 2) {
  game.prof.talkText = text;
  game.prof.talk = time;
}
function updatePowerHud() {
  $('power-boost').hidden = !(game.boost > 0);
  $('power-boost-bar').style.width = `${(game.boost / BOOST_TIME) * 100}%`;
  $('power-shield').hidden = !game.shield;
}
function stageBanner(stage) {
  const env = ENVS[stage % 4];
  const el = $('stage-banner');
  el.innerHTML = `<strong>${stage + 1}교시 시작!</strong><span>${env.name} · 속도 UP</span>`;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  $('stage-label').textContent = `${stage + 1}교시`;
}

/* ---------- 넘어짐 / 잡힘 ---------- */
function stumble(ob) {
  const me = game.me;
  Sound.play('hit');
  game.shake = 0.6;
  game.flash = 0.25;
  burst(LANES[ob.lane], 0.6, ob.z, 14, 'paper', ['#ffffff', '#fff8e1', '#e3f2fd']);
  if (game.prof.danger > 0) { caught('두 번 넘어져서 교수님께 잡혔어요!'); return; }
  me.stumble = 0.5;
  game.slowTimer = 1.2;
  game.prof.danger = DANGER_TIME;
  popup('꽈당!', '#ff5252', 38);
  say(pick(['F 줄 거야!!', '거의 다 잡았다!', '출석 체크다!']), 2.5);
}
function smash(ob) {
  ob.hit = true; ob.smashed = true;
  const def = OBSTACLES[ob.type];
  Sound.play('smash');
  game.shake = Math.max(game.shake, 0.35);
  burst(LANES[ob.lane], 0.7, ob.z, 18, 'chunk', [def.color, shade(def.color, -0.3), '#ffffff'], 1.4);
}
function caught(reason) {
  game.state = 'caught';
  game.reason = reason;
  game.caughtTimer = 1.4;
  game.shake = 1;
  game.flash = 0.6;
  say('잡았다 요놈!', 5);
  Sound.music(false);
  Sound.play('caught');
}
/* ---------- A+ 100개로 이어하기 ---------- */
function showContinue() {
  game.state = 'continue';
  game.continueTimer = CONTINUE_TIME;
  $('continue-coins').textContent = String(game.coins);
  $('continue-overlay').hidden = false;
  $('btn-continue').focus();
}
function revive() {
  if (game.state !== 'continue' || game.coins < CONTINUE_COST) return;
  game.coins -= CONTINUE_COST;
  game.continues++;
  $('coins').textContent = String(game.coins);
  $('continue-overlay').hidden = true;
  const me = game.me;
  game.state = 'play';
  game.invuln = 3;
  game.slowTimer = 0;
  game.obstacles = game.obstacles.filter((o) => o.z > 30);
  const f = game.fork;
  if (f && !f.chosen && f.d - game.dist < 6) {
    // 가운데 벽에 부딪혔던 경우: 옆 갈래로 옮겨서 다시 출발
    const side = me.x > 0.01 ? 1 : me.x < -0.01 ? -1 : (Math.random() < 0.5 ? -1 : 1);
    me.lane = side < 0 ? 0 : 2;
    me.x = LANES[me.lane];
    crossFork(side);
  }
  game.prof.danger = 0;
  game.prof.dist = 2.8;
  me.stumble = 0; me.slide = 0;
  game.flash = 0.5;
  Sound.music(true);
  Sound.play('power');
  popup('교수님 설득 성공! 다시 도망쳐!', '#ffeb3b', 34);
  say('다음엔 진짜 F야!!', 2.5);
}
function giveUp() {
  if (game.state !== 'continue') return;
  $('continue-overlay').hidden = true;
  showGameOver();
}

async function showGameOver() {
  game.state = 'over';
  $('over-time').textContent = formatTime(game.time);
  $('over-coins').textContent = String(game.coinsTotal);
  $('over-continue-hint').textContent = game.continues
    ? `A+로 ${game.continues}번 이어하기 했어요`
    : `A+ ${CONTINUE_COST}개를 모으면 잡혀도 이어하기 할 수 있어요 (이번 판 ${game.coinsTotal}개)`;
  $('over-stage').textContent = `${game.stage + 1}교시`;
  $('over-reason').textContent = game.reason;
  const bestEl = $('over-best'), rankEl = $('over-rank');
  bestEl.textContent = '기록 저장 중…';
  bestEl.classList.remove('new');
  rankEl.textContent = '';
  $('danger').classList.remove('on');
  $('warning').hidden = true;
  $('over-overlay').hidden = false;
  $('btn-retry').focus();

  // 기록 저장 (로그인했으면 랭킹에 반영)
  try {
    const r = await Store.recordRun({ time: game.time, coins: game.coinsTotal, stage: game.stage });
    bestEl.textContent = r.isNewBest ? '🎉 최고 기록 달성!' : `🏆 최고 기록 ${formatTime(r.prevBest)}`;
    bestEl.classList.toggle('new', r.isNewBest);
    if (r.guest) {
      rankEl.innerHTML = '게스트 기록은 랭킹에 안 올라가요. <a href="login.html?next=game">로그인하고 도전하기</a>';
    } else if (r.rank) {
      rankEl.textContent = `랭킹 ${r.total}명 중 ${r.rank}위`;
    }
    $('hud-best').textContent = formatTime(Math.max(r.prevBest, game.time));
  } catch (e) {
    bestEl.textContent = `기록을 저장하지 못했어요: ${e.message}`;
  }
}

/* ---------- 업데이트 ---------- */
function update(dt) {
  const me = game.me, prof = game.prof;
  game.t += dt;
  game.shake = Math.max(0, game.shake - dt * 2);
  game.flash = Math.max(0, game.flash - dt * 1.5);

  // 파티클 / 팝업
  const scroll = game.state === 'play' ? game.speed : 0;
  for (const p of game.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += (p.vz - scroll) * dt;
    p.vy -= (p.kind === 'paper' ? 4 : 14) * dt;
    if (p.kind === 'paper') { p.vx *= 0.98; p.vy = Math.max(p.vy, -1.2); }
    if (p.y < 0) { p.y = 0; p.vy *= -0.3; p.vx *= 0.6; }
    p.rot += p.vr * dt;
  }
  game.particles = game.particles.filter((p) => p.life > 0 && p.z > NEAR_Z);
  for (const p of game.popups) p.life -= dt;
  game.popups = game.popups.filter((p) => p.life > 0);
  prof.talk = Math.max(0, prof.talk - dt);

  if (game.state === 'ready') { me.t += dt * 0.25; prof.t += dt * 0.25; return; }
  if (game.state === 'countdown') {
    updateCountdown(dt);
    me.t += dt * 0.3; prof.t += dt * 0.3;
    return;
  }
  if (game.state === 'caught') {
    prof.dist += (1.0 - prof.dist) * Math.min(1, dt * 5);
    prof.x += (me.x - prof.x) * Math.min(1, dt * 6);
    prof.t += dt;
    game.caughtTimer -= dt;
    if (game.caughtTimer <= 0) {
      if (game.coins >= CONTINUE_COST) showContinue();
      else showGameOver();
    }
    return;
  }
  if (game.state === 'continue') {
    game.continueTimer -= dt;
    $('continue-bar').style.width = `${Math.max(0, game.continueTimer / CONTINUE_TIME) * 100}%`;
    if (game.continueTimer <= 0) giveUp();
    return;
  }
  if (game.state !== 'play') return;
  game.invuln = Math.max(0, game.invuln - dt);

  game.time += dt;
  $('timer').textContent = formatTime(game.time);

  // 교시 변경 → 시간대/속도 변화
  const stage = Math.floor(game.time / STAGE_TIME);
  if (stage !== game.stage) {
    game.stage = stage;
    game.envFrom = ENVS[(stage + 3) % 4];
    game.envTo = ENVS[stage % 4];
    game.envT = 0;
    stageBanner(stage);
    Sound.play('stage');
  }
  game.envT = Math.min(1, game.envT + dt / 3);

  // 속도
  const base = Math.min(27, 11 + game.time * 0.2);
  game.slowTimer = Math.max(0, game.slowTimer - dt);
  game.boost = Math.max(0, game.boost - dt);
  game.speed = base * (game.slowTimer > 0 ? 0.65 : 1) * (game.boost > 0 ? 1.55 : 1);
  const move = game.speed * dt;
  game.dist += move;
  fovK += ((game.boost > 0 ? 0.86 : 1) - fovK) * Math.min(1, dt * 4);

  // 플레이어
  me.t += dt * (game.speed / 12);
  me.x += (LANES[me.lane] - me.x) * Math.min(1, dt * 15);
  if (me.y > 0 || me.vy > 0) {
    me.vy -= GRAVITY * dt;
    me.y = Math.max(0, me.y + me.vy * dt);
    if (me.y === 0) {
      me.vy = 0;
      if (me.air) { me.air = false; burst(me.x, 0.05, 0.1, 6, 'dust', ['#d7c3a3', '#e8dcc6'], 0.5); }
    }
  }
  me.slide = Math.max(0, me.slide - dt);
  me.stumble = Math.max(0, me.stumble - dt);

  if (game.dist >= game.nextRow) spawnRow();
  updateFork();
  if (game.state !== 'play') return;

  // 장애물
  for (const ob of game.obstacles) {
    const def = OBSTACLES[ob.type];
    ob.z -= move + (def.moving || 0) * dt;
    if (def.moving && !ob.warned && ob.z < 45) { ob.warned = true; Sound.play('whoosh'); }
    if (ob.type === 'doorProf') updateDoorProf(ob, dt);
    if (ob.hit) continue;
    const overlapZ = ob.z < 0.3 && ob.z + def.depth > -0.3;
    const laneX = ob.x ?? LANES[ob.lane];
    if (game.invuln > 0) continue;
    if (!overlapZ || Math.abs(me.x - laneX) > 0.7) continue;

    let hit;
    if (def.kind === 'low') hit = me.y < def.h * 0.85;
    else if (def.kind === 'high') hit = me.slide <= 0;
    else hit = true;
    if (!hit) continue;

    if (game.boost > 0) { smash(ob); popup('부숴버려!', '#80deea', 32); continue; }
    if (game.shield) {
      game.shield = false;
      smash(ob);
      Sound.play('shield');
      popup('공결 처리!', '#b2ff59', 34);
      continue;
    }
    ob.hit = true;
    if (def.kind === 'tall') {
      if (Math.abs(me.x - laneX) < 0.35) { caught(`${def.label}에 정면으로 부딪혔어요!`); return; }
      me.lane = me.prevLane;  // 옆에서 스치면 튕겨 나감
    }
    stumble(ob);
    if (game.state !== 'play') return;
  }
  game.obstacles = game.obstacles.filter((ob) => ob.z > -CAM.back);

  // 코인 / 파워업
  const bodyY = me.y + (me.slide > 0 ? 0.4 : 0.85);
  for (const pu of game.pickups) {
    pu.z -= move;
    if (pu.taken) continue;
    if (Math.abs(pu.z) < 0.6 && Math.abs(me.x - LANES[pu.lane]) < 0.65 && Math.abs(bodyY - pu.y) < 0.9) {
      pu.taken = true;
      if (pu.kind === 'coin') {
        game.coins++;
        game.coinsTotal++;
        $('coins').textContent = String(game.coins);
        $('coins').parentElement.classList.toggle('ready', game.coins >= CONTINUE_COST);
        Sound.play('coin');
        burst(LANES[pu.lane], pu.y, pu.z, 5, 'spark', ['#fff59d', '#ffd54f', '#ffffff'], 0.6);
      } else if (pu.kind === 'drink') {
        game.boost = BOOST_TIME;
        prof.danger = 0;
        Sound.play('power');
        popup('에너지 드링크! 무적 질주!', '#80deea', 34);
        say('어딜 도망가!!', 2.5);
        burst(LANES[pu.lane], pu.y, pu.z, 20, 'spark', ['#80deea', '#ffffff', '#ffeb3b'], 1);
      } else {
        game.shield = true;
        Sound.play('power');
        popup('공결서 획득! 1회 방어', '#b2ff59', 34);
        burst(LANES[pu.lane], pu.y, pu.z, 20, 'spark', ['#b2ff59', '#ffffff'], 1);
      }
    }
  }
  game.pickups = game.pickups.filter((p) => p.z > NEAR_Z && !p.taken);
  updatePowerHud();

  // 교수님: 평소엔 바로 뒤, 넘어지면 바짝, 부스터 땐 멀어짐
  prof.danger = Math.max(0, prof.danger - dt);
  const target = game.boost > 0 ? 3.4 : prof.danger > 0 ? 1.62 : 2.0;
  prof.dist += (target - prof.dist) * Math.min(1, dt * 2.2);
  prof.x += (me.x - prof.x) * Math.min(1, dt * 3.5);
  prof.t += dt * (game.speed / 12);
  if (prof.talk <= 0 && Math.random() < dt * 0.25 && game.boost <= 0) {
    say(pick(['거기 서!!', '출석 부른다!', '너 몇 학번이야!', '과제는 냈어?!']), 1.8);
  }

  $('danger').classList.toggle('on', prof.danger > 0);
  $('warning').hidden = !(prof.danger > 0);
  $('boost-fx').classList.toggle('on', game.boost > 0);

  camX += (me.x * 0.55 - camX) * Math.min(1, dt * 6);
  game.roll += (-mainCurv(8) * 4 - game.roll) * Math.min(1, dt * 3);
}

/* ---------- 문에서 튀어나오는 교수님 ---------- */
function updateDoorProf(ob, dt) {
  const wallX = ob.side * (WALL_X - 0.45);
  if (!ob.out && ob.z < game.speed * 1.45) {
    ob.out = true;
    game.openDoors.add(`${ob.side}:${ob.seg}`);
    Sound.play('smash');
    game.shake = Math.max(game.shake, 0.25);
  }
  if (!ob.out) return;
  ob.outT += dt;
  if (ob.outT < 0.35) {
    const e = 1 - (1 - ob.outT / 0.35) ** 3;
    ob.x = lerp(wallX, LANES[ob.lane], e);
  } else {
    ob.x = ob.x ?? LANES[ob.lane];
    if (ob.cross) ob.x += (LANES[1] - ob.x) * Math.min(1, dt * 1.6); // 가운데 레인으로 걸어옴
  }
}

/* ---------- 갈림길 진행 ---------- */
function updateFork() {
  const me = game.me;
  // 다음 갈림길 만들기
  if (!game.fork && game.dist + FAR_Z + 20 > game.nextForkD) {
    const places = pick(FORK_PLACES);
    const d = game.nextForkD;
    game.fork = { d, chosen: null, places: Math.random() < 0.5 ? places : [places[1], places[0]], warned: false };
    game.forks++;
    const sign = $('turn-sign');
    sign.textContent = '';
    game.fork.places.forEach((name, i) => {
      const el = document.createElement('span');
      el.textContent = i ? `${name} ▶` : `◀ ${name}`;
      const sm = document.createElement('small');
      sm.textContent = '가운데는 벽!';
      el.appendChild(sm);
      sign.appendChild(el);
    });
    // 한쪽 레인에 갈림길로 이어지는 A+ 줄
    const lane = Math.random() < 0.5 ? 0 : 2;
    for (let k = 0; k < 9; k++) game.pickups.push({ kind: 'coin', lane, z: d - game.dist - 15 + k * 1.5, y: 0.6 });
  }
  const f = game.fork;
  if (!f) { $('turn-sign').hidden = true; return; }
  const fz = f.d - game.dist;

  if (!f.chosen) {
    $('turn-sign').hidden = !(fz < 62 && fz > 0);
    if (!f.warned && fz < 62) { f.warned = true; Sound.play('stage'); say('어느 쪽으로 가나 보자!', 1.8); }
    if (fz <= 0.25) {
      if (Math.abs(me.x) < FORK_DIV + 0.2) {
        if (game.boost > 0 || game.invuln > 0) {
          // 무적일 땐 가까운 쪽으로 미끄러져 들어감
          const side = me.x > 0.01 ? 1 : me.x < -0.01 ? -1 : (Math.random() < 0.5 ? -1 : 1);
          me.lane = side < 0 ? 0 : 2;
          me.x = LANES[me.lane];
          crossFork(side);
        } else {
          game.shake = 1.2;
          burst(me.x, 1.2, 0.3, 18, 'paper', ['#ffffff', '#fff59d', '#f8bbd0'], 1);
          Sound.play('hit');
          caught('갈림길 가운데 벽에 정면으로 부딪혔어요!');
        }
        return;
      }
      crossFork(me.x < 0 ? -1 : 1);
    }
  } else if (game.dist - f.d > FORK_END + 8) {
    game.fork = null;                       // 다 지나감: 고른 길이 그대로 원래 복도가 됨
    game.nextForkD = game.dist + rand(300, 460);
  }
}

function crossFork(side) {
  const f = game.fork, me = game.me, off = side * 1.3;
  f.chosen = side;
  // 고른 갈래를 새 기준 복도로: 좌표를 옮김
  me.x -= off; me.lane = 1; me.prevLane = 1;
  camX -= off;
  game.prof.x -= off;
  for (const p of game.particles) p.x -= off;
  game.obstacles = game.obstacles.filter((o) => o.z > 1);
  for (const o of game.obstacles) { if (o.x != null) o.x -= off; }
  game.pickups = [];
  $('turn-sign').hidden = true;
  Sound.play('whoosh');
  popup(`${f.places[side < 0 ? 0 : 1]} 쪽으로!`, '#ffeb3b', 32);
}

/* ---------- 그리기: 복도 ---------- */
function curEnv() { return mixEnv(game.envFrom, game.envTo, game.envT); }

function drawWorld(env) {
  ctx.fillStyle = '#efe0bd';
  ctx.fillRect(0, 0, W, H);
  const f = game.fork;
  if (!f) { setPX(0, 0); drawCorridor(env, NEAR_Z, FAR_Z); return; }

  const fz = f.d - game.dist;
  const base = (f.chosen || 0) * 1.3;
  // 갈라진 두 복도
  // (고른 뒤엔 가운데 벽에 가려 반대쪽 갈래는 안 보임)
  const order = f.chosen ? [f.chosen] : [-1, 1];
  for (const b of order) {
    setPX(b, b * 1.3 - base);
    if (fz + FORK_NECK[1] < FAR_Z) drawCorridor(env, fz + FORK_NECK[1], FAR_Z);
    drawNeck(b, fz, env);
  }
  // 갈림길 전 복도 + 가운데 벽
  setPX(FK.C, -base);
  if (fz > NEAR_Z) {
    drawDivider(fz, f);
    drawCorridor(env, NEAR_Z, fz, f.chosen ? null : fz);
  }
  mainPX();
}

// 벽 사이가 일정한 보통 복도 [z0, z1]
function drawCorridor(env, z0, z1, forkAhead = null) {
  z0 = Math.max(NEAR_Z, z0); z1 = Math.min(FAR_Z, z1);
  if (z1 <= z0) return;
  // 천장 / 벽 / 바닥
  flatRect(CEIL_Y, -WALL_X, WALL_X, z0, z1, '#efe5cc');
  wallRect(-WALL_X, 0, CEIL_Y, z0, z1, '#f7e9c6');
  wallRect(WALL_X, 0, CEIL_Y, z0, z1, '#f3e2b8');
  wallRect(-WALL_X + 0.001, 0, 1.15, z0, z1, '#9cc4a4');   // 아래쪽 벽 (투톤)
  wallRect(WALL_X - 0.001, 0, 1.15, z0, z1, '#93bb9b');
  wallRect(-WALL_X + 0.002, 1.15, 1.22, z0, z1, '#6d9c78');
  wallRect(WALL_X - 0.002, 1.15, 1.22, z0, z1, '#6d9c78');
  flatRect(0, -WALL_X, WALL_X, z0, z1, '#d9c09a');

  // 복도 끝 문 (밝은 빛)
  if (z1 >= FAR_Z) {
    face([[-WALL_X, 0, FAR_Z], [WALL_X, 0, FAR_Z], [WALL_X, CEIL_Y, FAR_Z], [-WALL_X, CEIL_Y, FAR_Z]], '#e2cfa6');
    face([[-1.3, 0, FAR_Z], [1.3, 0, FAR_Z], [1.3, 3.2, FAR_Z], [-1.3, 3.2, FAR_Z]], curEnv().end);
  }

  // 바닥 타일 체크무늬
  const TILE = 1.2;
  const k0 = Math.floor((game.dist + z0) / TILE);
  for (let k = k0; ; k++) {
    const a = k * TILE - game.dist;
    if (a > z1) break;
    const ta = Math.max(a, z0), tb = Math.min(a + TILE, z1);
    for (let c = 0; c < 4; c++) {
      if (((k + c) & 1) === 0) flatRect(0, -WALL_X + c * 1.2, -WALL_X + (c + 1) * 1.2, ta, tb, '#cdb287');
    }
  }
  // 레인 가이드
  for (const lx of [-0.65, 0.65]) flatRect(0.002, lx - 0.025, lx + 0.025, z0, z1, 'rgba(255,255,255,0.4)');

  // 갈림길 예고: 가운데 레인 위험 표시 + 양옆 화살표
  if (forkAhead != null) drawForkFloor(forkAhead, z0);

  // 벽 장식 (먼 곳부터, 구간에 다 들어가는 것만)
  const firstI = Math.floor((game.dist + z0) / SEG) - 1;
  const lastI = Math.floor((game.dist + z1) / SEG);
  for (let i = lastI; i >= firstI; i--) {
    const z = i * SEG - game.dist;
    if (z0 > NEAR_Z && z < z0 - 0.01) continue;
    if (z1 < FAR_Z && z + SEG > z1 + 0.01) continue;
    drawSegment(-1, i, z, env);
    drawSegment(1, i, z, env);
  }

  // 천장 형광등
  const LG = 4.5;
  const l0 = Math.floor((game.dist + z0) / LG);
  for (let k = l0; ; k++) {
    const z = k * LG - game.dist;
    if (z > z1 - 1.3) break;
    if (z >= z0) flatRect(CEIL_Y - 0.01, -0.7, 0.7, z, z + 1.3, '#ffffff');
  }
}

// 갈라진 직후 좁은 통로 (벽이 비스듬히 넓어짐)
function drawNeck(b, fz, env) {
  const z0 = Math.max(NEAR_Z, fz), z1 = Math.min(FAR_Z, fz + FORK_NECK[1]);
  if (z1 <= z0) return;
  const cuts = [];
  for (let a = z0; a < z1;) {
    const nb = Math.min(z1, a + clamp(0.6 + (a + CAM.back) * 0.08, 0.6, 3));
    cuts.push([a, nb]);
    a = nb;
  }
  for (let i = cuts.length - 1; i >= 0; i--) {
    const [a, c] = cuts[i];
    const [la, ra] = neckWalls(b, a - fz), [lc, rc] = neckWalls(b, c - fz);
    const e = c + 0.03;
    face([[la, CEIL_Y, a], [ra, CEIL_Y, a], [rc, CEIL_Y, e], [lc, CEIL_Y, e]], '#efe5cc');
    face([[la, 0, a], [la, CEIL_Y, a], [lc, CEIL_Y, e], [lc, 0, e]], '#f7e9c6');
    face([[ra, 0, a], [ra, CEIL_Y, a], [rc, CEIL_Y, e], [rc, 0, e]], '#f3e2b8');
    face([[la, 0, a], [la, 1.15, a], [lc, 1.15, e], [lc, 0, e]], '#9cc4a4');
    face([[ra, 0, a], [ra, 1.15, a], [rc, 1.15, e], [rc, 0, e]], '#93bb9b');
    face([[la, 1.15, a], [la, 1.22, a], [lc, 1.22, e], [lc, 1.15, e]], '#6d9c78');
    face([[ra, 1.15, a], [ra, 1.22, a], [rc, 1.22, e], [rc, 1.15, e]], '#6d9c78');
    face([[la, 0, a], [ra, 0, a], [rc, 0, e], [lc, 0, e]], (Math.floor((game.dist + a) / 1.2) & 1) ? '#d9c09a' : '#cdb287');
    // 기둥 / 창문(바깥 벽) / 포스터(안쪽 벽)
    const outerX = b < 0 ? (z) => neckWalls(b, z - fz)[0] : (z) => neckWalls(b, z - fz)[1];
    const innerX = b < 0 ? (z) => neckWalls(b, z - fz)[1] : (z) => neckWalls(b, z - fz)[0];
    const k0 = Math.floor((game.dist + a) / 4), k1 = Math.floor((game.dist + c) / 4);
    for (let k = k1; k >= k0; k--) {
      const w = k * 4 - game.dist;
      neckQuad(outerX, 1.6, 3.8, w + 0.9, w + 3.3, a, c, '#7b5e3c');
      neckQuad(outerX, 1.7, 3.7, w + 1.0, w + 3.2, a, c, env.win);
      neckQuad(innerX, 1.5, 2.7, w + 1.3, w + 2.7, a, c, (k & 1) ? '#fff59d' : '#b3e5fc');
      neckQuad(outerX, 0, CEIL_Y, w, w + 0.45, a, c, '#e4d2a8');
      neckQuad(innerX, 0, CEIL_Y, w, w + 0.45, a, c, '#e4d2a8');
    }
    // 통로 가운데 형광등
    if (Math.floor((game.dist + a) / 3) !== Math.floor((game.dist + c) / 3)) {
      const mx = (la + ra) / 2;
      face([[mx - 0.4, CEIL_Y - 0.01, a], [mx + 0.4, CEIL_Y - 0.01, a], [mx + 0.4, CEIL_Y - 0.01, c], [mx - 0.4, CEIL_Y - 0.01, c]], '#ffffff');
    }
  }
  // 통로가 너무 멀어 끝이 잘릴 때 끝면
  if (fz + FORK_NECK[1] > FAR_Z && FAR_Z > fz) {
    const [l, r] = neckWalls(b, FAR_Z - fz);
    face([[l, 0, FAR_Z], [r, 0, FAR_Z], [r, CEIL_Y, FAR_Z], [l, CEIL_Y, FAR_Z]], '#e2cfa6');
    face([[l + 0.3, 0, FAR_Z], [r - 0.3, 0, FAR_Z], [r - 0.3, 3.2, FAR_Z], [l + 0.3, 3.2, FAR_Z]], env.end);
  }
}

// 비스듬한 벽 위의 사각형 [z0, z1]을 지금 조각 [a, c]만큼 잘라 그림
function neckQuad(xAt, y0, y1, z0, z1, a, c, color) {
  const p = Math.max(z0, a), q = Math.min(z1, c);
  if (q <= p) return;
  const xp = xAt(p), xq = xAt(q);
  const inset = xp < 0 ? 0.004 : -0.004;
  face([[xp + inset, y0, p], [xp + inset, y1, p], [xq + inset, y1, q], [xq + inset, y0, q]], color);
}

// 갈림길 가운데 벽 정면 + 갈래 위 안내판
function drawDivider(fz, f) {
  const D = FORK_DIV;
  face([[-D, 0, fz], [D, 0, fz], [D, CEIL_Y, fz], [-D, CEIL_Y, fz]], '#b5523b');
  for (let y = 0.35; y < CEIL_Y; y += 0.35) {
    face([[-D, y, fz - 0.005], [D, y, fz - 0.005], [D, y + 0.04, fz - 0.005], [-D, y + 0.04, fz - 0.005]], '#8e3b28');
  }
  // 노랑-검정 경고 줄무늬
  const n = 6, w = (2 * D) / n;
  for (let k = 0; k < n; k++) {
    const x0 = -D + k * w;
    face([[x0, 0, fz - 0.01], [x0 + w, 0, fz - 0.01], [x0 + w, 0.7, fz - 0.01], [x0, 0.7, fz - 0.01]], k % 2 ? '#2b1d14' : '#ffd600');
  }
  // 모서리 기둥
  R.box(-D - 0.08, -D + 0.08, 0, CEIL_Y, fz - 0.12, fz + 0.02, '#eadbb6');
  R.box(D - 0.08, D + 0.08, 0, CEIL_Y, fz - 0.12, fz + 0.02, '#eadbb6');
  // 포스터
  face([[-0.55, 1.55, fz - 0.02], [0.55, 1.55, fz - 0.02], [0.55, 3.45, fz - 0.02], [-0.55, 3.45, fz - 0.02]], '#fffde7', EDGE);
  R.text('복도에서', 0, 3.05, fz - 0.03, 0.27, '#c62828');
  R.text('뛰지', 0, 2.55, fz - 0.03, 0.42, '#c62828');
  R.text('마시오!', 0, 2.0, fz - 0.03, 0.32, '#c62828');
  // 갈래마다 매달린 안내판
  for (const b of [-1, 1]) {
    const x0 = b < 0 ? -WALL_X + 0.15 : D + 0.15, x1 = b < 0 ? -D - 0.15 : WALL_X - 0.15;
    R.box(x0, x1, 4.25, 4.95, fz - 0.15, fz - 0.05, '#2e7d32');
    const name = f.places[b < 0 ? 0 : 1];
    R.text(b < 0 ? `◀ ${name}` : `${name} ▶`, (x0 + x1) / 2, 4.6, fz - 0.16, 0.36, '#ffffff');
  }
  // 가까워지면 깜빡이는 경고등
  if (fz < 40 && Math.sin(game.t * 12) > 0) R.glow(0, 4.4, fz - 0.2, 0.8, 'rgba(255,60,40,0.8)');
}

// 갈림길 앞 바닥: 가운데 레인 빨간 줄무늬, 양옆 레인에 바깥쪽 화살표
function drawForkFloor(fz, z0) {
  for (let k = 0; k < 9; k++) {
    const a = fz - 16 + k * 1.8;
    if (a + 0.9 < z0 || a > fz) continue;
    flatRect(0.003, -0.55, 0.55, Math.max(a, z0), Math.min(a + 0.9, fz), k % 2 ? '#ffd600' : '#e53935');
  }
  for (const b of [-1, 1]) {
    for (const d of [12, 6]) {
      const z = fz - d, x = b * 1.3;
      if (z < z0 + 0.5) continue;
      face([[x - 0.4 * b, 0.004, z], [x + 0.05 * b, 0.004, z + 0.9], [x + 0.45 * b, 0.004, z + 1.6],
        [x + 0.2 * b, 0.004, z + 0.5], [x - 0.15 * b, 0.004, z - 0.3]], 'rgba(255,255,255,0.75)');
    }
  }
}

function sideBox(side, d, y0, y1, z0, z1, color) {
  if (z1 < NEAR_Z || z0 > FAR_Z) return;
  z0 = Math.max(NEAR_Z, z0);
  const x0 = side < 0 ? -WALL_X : WALL_X - d;
  const x1 = side < 0 ? -WALL_X + d : WALL_X;
  R.box(x0, x1, y0, y1, z0, z1, color);
}

function drawSegment(side, i, z, env) {
  if (z + 9 < NEAR_Z || z > FAR_Z) return;
  const wx = side * (WALL_X - 0.003);
  const seed = ((i * 7919 + (side > 0 ? 31 : 0)) % 97 + 97) % 97;

  // 문 + 교실 팻말
  if (z + 3.4 > NEAR_Z) {
    wallRect(wx, 0, 2.55, z + 1.4, z + 3.4, '#6d4c41');
    if (game.openDoors.has(`${side}:${i}`)) {
      // 벌컥 열린 문
      wallRect(wx - side * 0.001, 0.05, 2.45, z + 1.5, z + 3.3, '#2b1d14');
      sideBox(side, 0.95, 0.05, 2.45, z + 1.5, z + 1.56, '#b08968');
    } else {
      wallRect(wx - side * 0.001, 0.05, 2.45, z + 1.5, z + 3.3, '#b08968');
      wallRect(wx - side * 0.002, 1.45, 2.2, z + 1.75, z + 3.05, env.win);
      wallRect(wx - side * 0.003, 1.45, 2.2, z + 2.38, z + 2.42, '#6d4c41');
    }
    const d = 0.7, signZ = z + 2.35;
    if (signZ > NEAR_Z) {
      sideBox(side, d, 2.75, 3.1, signZ, signZ + 0.05, '#2e7d32');
      R.text(`${(Math.abs(i) % 3) + 1}-${(seed % 9) + 1}`, side * (WALL_X - d / 2), 2.925, signZ - 0.005, 0.24, '#ffffff');
    }
  }

  // 사물함 / 창문 / 게시판
  const type = seed % 3;
  if (type === 0 || (type === 2 && side < 0)) {
    const cols = ['#4f8fd6', '#3f7fc4', '#5a9be6'];
    for (let k = 4; k >= 0; k--) {
      const a = z + 4 + k * 0.88;
      if (a + 0.86 < NEAR_Z || a > FAR_Z) continue;
      sideBox(side, 0.38, 0, 2.05, a, a + 0.86, cols[(k + seed) % 3]);
      const fx = side * (WALL_X - 0.381);
      wallRect(fx, 1.6, 1.64, a + 0.2, a + 0.66, 'rgba(0,0,0,0.25)');
      wallRect(fx, 1.5, 1.54, a + 0.2, a + 0.66, 'rgba(0,0,0,0.25)');
      wallRect(fx, 0.95, 1.15, a + 0.68, a + 0.74, '#e0e0e0');
      wallRect(fx, 1.75, 1.88, a + 0.3, a + 0.56, '#fffde7');
    }
  } else if (type === 1) {
    // 창문 + 햇살
    wallRect(wx, 1.5, 3.9, z + 4, z + 8.6, '#7b5e3c');
    wallRect(wx - side * 0.001, 1.6, 3.8, z + 4.1, z + 8.5, env.win);
    wallRect(wx - side * 0.002, 1.6, 3.8, z + 6.27, z + 6.33, '#7b5e3c');
    wallRect(wx - side * 0.002, 2.67, 2.73, z + 4.1, z + 8.5, '#7b5e3c');
    if (env.sun > 0.01 && z + 4 > NEAR_Z) {
      const [r, g, b] = env.sunCol;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      face([[wx, 0.001, z + 4.2], [wx, 0.001, z + 8.4], [wx - side * 3.0, 0.001, z + 10.4], [wx - side * 3.0, 0.001, z + 6.2]],
        `rgba(${r},${g},${b},${env.sun * 0.55})`);
      face([[wx, 3.8, z + 4.2], [wx, 3.8, z + 8.4], [wx - side * 3.0, 0.001, z + 10.4], [wx - side * 3.0, 0.001, z + 6.2]],
        `rgba(${r},${g},${b},${env.sun * 0.18})`);
      ctx.restore();
    }
  } else {
    // 게시판
    wallRect(wx, 1.45, 3.0, z + 4.2, z + 8.2, '#8d6e63');
    wallRect(wx - side * 0.001, 1.52, 2.93, z + 4.3, z + 8.1, '#d7a86e');
    const papers = ['#fff59d', '#ffffff', '#f8bbd0', '#b3e5fc', '#c8e6c9'];
    for (let k = 0; k < 5; k++) {
      const pz = z + 4.5 + k * 0.72, py = 1.75 + ((seed + k * 13) % 5) * 0.12;
      wallRect(wx - side * 0.002, py, py + 0.55, pz, pz + 0.5, papers[(seed + k) % 5]);
    }
  }

  // 소화기
  if ((seed & 3) === 1) sideBox(side, 0.22, 0, 0.62, z + 3.6, z + 3.8, '#e53935');
  // 기둥
  sideBox(side, 0.28, 0, CEIL_Y, z, z + 0.6, '#eadbb6');
}

/* ---------- 그리기: 물체 ---------- */
function drawShadow(x, y, z, r) {
  const p = project(x, 0.003, z);
  if (!p) return;
  ctx.fillStyle = `rgba(30,20,10,${0.28 - Math.min(0.18, y * 0.1)})`;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, r * p.s * (1 - Math.min(0.4, y * 0.2)), r * p.s * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawChar(type, x, y, z, t, state, lean = 0) {
  const pf = project(x, y, z), ph = project(x, y + CHAR_H, z), pm = project(x, y + CHAR_H / 2, z);
  if (!pf || !ph || !pm) return null;
  const sy = (pf.y - ph.y) / 70, sx = pm.s * CHAR_H / 70;
  drawCharacterBack(ctx, type, pf.x, pf.y, { sx, sy, t, state, lean });
  return { pf, ph, sx, sy };
}

function playerState() {
  const me = game.me;
  if (game.state === 'caught' || game.state === 'over' || me.stumble > 0) return 'stumble';
  if (me.slide > 0 && me.y <= 0.01) return 'slide';
  if (me.y > 0.01) return 'jump';
  return 'run';
}

function drawPlayer() {
  const me = game.me;
  drawShadow(me.x, me.y, 0, 0.45);
  if (game.boost > 0) {
    // 질주 잔상
    for (let k = 3; k >= 1; k--) {
      ctx.globalAlpha = 0.12 * (4 - k);
      drawChar(player.gender, me.x, me.y, -k * 0.35, me.t - k * 0.04, playerState());
    }
    ctx.globalAlpha = 1;
  }
  if (game.invuln > 0 && Math.floor(game.t * 12) % 2) ctx.globalAlpha = 0.35;
  const r = drawChar(player.gender, me.x, me.y, 0, me.t, playerState(), mainCurv(4) * 12);
  ctx.globalAlpha = 1;
  if (r && game.shield) {
    const cx = r.pf.x, cyy = (r.pf.y + r.ph.y) / 2, rad = (r.pf.y - r.ph.y) * 0.68;
    const g = ctx.createRadialGradient(cx, cyy, rad * 0.6, cx, cyy, rad);
    g.addColorStop(0, 'rgba(178,255,89,0)');
    g.addColorStop(1, `rgba(178,255,89,${0.35 + Math.sin(game.t * 6) * 0.12})`);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cyy, rad, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(220,255,170,0.8)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

function drawProfessor() {
  const prof = game.prof;
  const z = -prof.dist;
  drawShadow(prof.x, 0, z, 0.55);
  const r = drawChar('professor', prof.x, 0, z, prof.t, 'run');
  if (!r || prof.talk <= 0) return;
  // 말풍선 (머리 옆)
  const text = prof.talkText;
  const fs = clamp(H * 0.028, 14, 26);
  ctx.save();
  ctx.font = `${fs}px "Jua", sans-serif`;
  const tw = ctx.measureText(text).width + fs * 1.2;
  let bx = r.pf.x + r.sx * 34 + tw / 2;
  if (bx + tw / 2 > W - 8) bx = r.pf.x - r.sx * 34 - tw / 2;
  const by = Math.min(H - fs * 2, r.ph.y + fs * 0.5);
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#2b1d14';
  ctx.lineWidth = 3;
  _rrPath(ctx, bx - tw / 2, by - fs, tw, fs * 1.8, fs * 0.7);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#c62828';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, bx, by - fs * 0.1);
  ctx.restore();
}

function drawPickup(pu) {
  const x = LANES[pu.lane];
  const bobY = pu.y + Math.sin(game.t * 4 + pu.z) * 0.06;
  const p = project(x, bobY, pu.z);
  if (!p) return;
  if (pu.kind === 'coin') {
    const r = 0.22 * p.s;
    const spin = Math.abs(Math.cos(game.t * 5 + pu.z * 0.7));
    drawShadow(x, pu.y, pu.z, 0.18);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(Math.max(0.12, spin), 1);
    const g = ctx.createLinearGradient(0, -r, 0, r);
    g.addColorStop(0, '#fff59d'); g.addColorStop(0.5, '#ffca28'); g.addColorStop(1, '#ff8f00');
    ctx.fillStyle = g;
    ctx.strokeStyle = '#8d5a00';
    ctx.lineWidth = Math.max(1, r * 0.12);
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    if (spin > 0.4 && r > 6) {
      ctx.fillStyle = '#8d5a00';
      ctx.font = `${r * 0.95}px "Jua", sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('A+', 0, r * 0.05);
    }
    ctx.restore();
    return;
  }
  // 파워업: 빛나는 후광 + 아이템
  const r = 0.38 * p.s;
  drawShadow(x, pu.y, pu.z, 0.3);
  R.glow(x, bobY, pu.z, 0.75, pu.kind === 'drink' ? 'rgba(128,222,234,0.6)' : 'rgba(178,255,89,0.6)');
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(Math.sin(game.t * 3) * 0.2);
  ctx.strokeStyle = '#2b1d14';
  ctx.lineWidth = Math.max(1.5, r * 0.08);
  if (pu.kind === 'drink') {
    _rrPath(ctx, -r * 0.45, -r * 0.8, r * 0.9, r * 1.6, r * 0.2);
    const g = ctx.createLinearGradient(-r, 0, r, 0);
    g.addColorStop(0, '#00acc1'); g.addColorStop(0.5, '#4dd0e1'); g.addColorStop(1, '#00838f');
    ctx.fillStyle = g; ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffeb3b';
    ctx.beginPath();
    ctx.moveTo(r * 0.1, -r * 0.5); ctx.lineTo(-r * 0.25, r * 0.08); ctx.lineTo(0, r * 0.08);
    ctx.lineTo(-r * 0.1, r * 0.55); ctx.lineTo(r * 0.25, -r * 0.08); ctx.lineTo(0, -r * 0.08);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  } else {
    _rrPath(ctx, -r * 0.6, -r * 0.8, r * 1.2, r * 1.6, r * 0.08);
    ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#90a4ae';
    for (let k = 0; k < 3; k++) ctx.fillRect(-r * 0.4, -r * 0.5 + k * r * 0.25, r * 0.8, r * 0.07);
    ctx.strokeStyle = '#d32f2f';
    ctx.lineWidth = Math.max(1.5, r * 0.09);
    ctx.beginPath(); ctx.arc(r * 0.15, r * 0.38, r * 0.3, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#d32f2f';
    ctx.font = `${r * 0.28}px "Jua", sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('공결', r * 0.15, r * 0.4);
  }
  ctx.restore();
}

function drawDoorProf(ob) {
  const pf = project(ob.x, 0, ob.z), ph = project(ob.x, 1.85, ob.z);
  if (!pf || !ph) return;
  // 튀어나오기 직전: 문 앞에 느낌표
  if (!ob.out) {
    if (ob.z < game.speed * 2.4 && Math.sin(game.t * 18) > 0) {
      const p = project(ob.side * (WALL_X - 0.3), 2.9, ob.z);
      if (p) {
        const s = clamp(p.s * 0.4, 16, 46);
        ctx.save();
        ctx.font = `${s}px "Jua", sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineWidth = 5; ctx.strokeStyle = '#fff';
        ctx.strokeText('!', p.x, p.y);
        ctx.fillStyle = '#ff1744';
        ctx.fillText('!', p.x, p.y);
        ctx.restore();
      }
    }
    return;
  }
  if (ob.smashed) return;
  drawShadow(ob.x, 0, ob.z + 0.2, 0.45);
  const scale = (pf.y - ph.y) / 80;
  const moving = ob.outT < 0.35 || (ob.cross && Math.abs(ob.x - LANES[1]) > 0.05);
  drawCharacter(ctx, 'professor2', pf.x, pf.y, { scale, t: game.t, running: moving, facing: -ob.side });
  // 말풍선
  if (ob.z > 0.5) {
    const fs = clamp(scale * 15, 12, 24);
    ctx.save();
    ctx.font = `${fs}px "Jua", sans-serif`;
    const tw = ctx.measureText(ob.line).width + fs;
    const bx = pf.x, by = ph.y - fs * 1.2;
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#2b1d14'; ctx.lineWidth = 2.5;
    _rrPath(ctx, bx - tw / 2, by - fs * 0.85, tw, fs * 1.6, fs * 0.6);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1a237e';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(ob.line, bx, by);
    ctx.restore();
  }
}

function drawObstacle3D(ob) {
  if (ob.type === 'doorProf') { drawDoorProf(ob); return; }
  if (ob.smashed) return;
  const def = OBSTACLES[ob.type];
  const a = clamp((SPAWN_Z + 12 - ob.z) / 10, 0, 1);
  if (a <= 0) return;
  ctx.globalAlpha = a;
  const x = LANES[ob.lane];
  face([[x - 0.6, 0.002, ob.z - 0.05], [x + 0.6, 0.002, ob.z - 0.05], [x + 0.6, 0.002, ob.z + def.depth], [x - 0.6, 0.002, ob.z + def.depth]], 'rgba(40,25,10,0.18)');
  def.draw(R, x, ob.z, game.t);
  ctx.globalAlpha = 1;
  // 다가오는 급식 카트 경고 표시
  if (def.moving && ob.z > 6 && ob.z < 42 && Math.sin(game.t * 16) > -0.3) {
    const p = project(x, 2.6, Math.min(ob.z, 18));
    if (p) {
      const s = clamp(p.s * 0.35, 18, 44);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.fillStyle = '#ff1744';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.6); ctx.lineTo(s * 0.6, s * 0.45); ctx.lineTo(-s * 0.6, s * 0.45);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = `${s * 0.6}px "Jua", sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('!', 0, s * 0.12);
      ctx.restore();
    }
  }
}

function drawParticles() {
  for (const p of game.particles) {
    const q = project(p.x, p.y, p.z);
    if (!q) continue;
    const s = p.size * q.s;
    const a = clamp(p.life / 0.5, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(q.x, q.y);
    ctx.rotate(p.rot);
    if (p.kind === 'spark') {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = p.color;
      ctx.beginPath();
      for (let k = 0; k < 8; k++) {
        const rr = k % 2 ? s * 0.4 : s;
        ctx.lineTo(Math.cos(k * Math.PI / 4) * rr, Math.sin(k * Math.PI / 4) * rr);
      }
      ctx.closePath(); ctx.fill();
    } else if (p.kind === 'dust') {
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(0, 0, s * (1.6 - a * 0.6), 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.scale(1, Math.cos(p.rot * 1.7));
      ctx.fillStyle = p.color;
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.lineWidth = 1;
      ctx.fillRect(-s / 2, -s * 0.35, s, s * 0.7);
      ctx.strokeRect(-s / 2, -s * 0.35, s, s * 0.7);
    }
    ctx.restore();
  }
}

/* ---------- 화면 효과 ---------- */
function drawLighting(env) {
  // 시간대 색 (곱하기)
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = env.tint;
  ctx.fillRect(-50, -50, W + 100, H + 100);
  ctx.restore();

  // 형광등 빛 + 바닥 반사 (갈림길이면 각 갈래 복도 기준으로)
  const f = game.fork;
  const fz = f ? f.d - game.dist : 0;
  const base = f ? (f.chosen || 0) * 1.3 : 0;
  const frames = (z) => {
    if (!f) return [[0, 0]];
    if (z < fz) return [[FK.C, -base]];
    if (z > fz + FORK_NECK[1]) return [[-1, -1.3 - base], [1, 1.3 - base]];
    return [];
  };
  const LG = 4.5;
  const l0 = Math.floor((game.dist + NEAR_Z) / LG);
  for (let k = l0; ; k++) {
    const z = k * LG - game.dist + 0.65;
    if (z > FAR_Z * 0.7) break;
    for (const [b, ox] of frames(z)) {
      setPX(b, ox);
      if (Math.abs(PX.ox + shiftAt(z)) > 2.5) continue;   // 옆으로 꺾여 벽에 가려진 곳
      R.glow(0, CEIL_Y - 0.1, z, 1.6, `rgba(255,250,225,${0.12 + env.light * 0.35})`);
      const p = project(0, 0.01, z);
      if (!p) continue;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(p.x, p.y);
      ctx.scale(1, 0.3);
      const rad = 1.1 * p.s;
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rad);
      g.addColorStop(0, `rgba(255,250,230,${0.08 + env.light * 0.2})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-rad, -rad, rad * 2, rad * 2);
      ctx.restore();
    }
  }

  // 복도 끝 빛
  for (const [b, ox] of frames(FAR_Z)) {
    setPX(b, ox);
    if (Math.abs(PX.ox + shiftAt(FAR_Z)) > 3) continue;
    const e = project(0, 1.6, FAR_Z);
    if (!e) continue;
    const g = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, H * 0.35);
    g.addColorStop(0, 'rgba(255,250,235,0.35)');
    g.addColorStop(1, 'rgba(255,250,235,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
  mainPX();
}

function drawScreenFx() {
  // 속도선
  const fast = game.boost > 0 ? 1 : clamp((game.speed - 17) / 10, 0, 1);
  if (fast > 0 && game.state === 'play') {
    const vp = project(0, 1, 40);
    const vx = vp ? vp.x : W / 2, vy = horizonY + H * 0.05;
    ctx.save();
    ctx.strokeStyle = game.boost > 0 ? 'rgba(160,240,255,0.55)' : 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    const n = Math.round(10 + fast * 20);
    for (let i = 0; i < n; i++) {
      const ang = Math.random() * Math.PI * 2;
      const r1 = Math.max(W, H) * rand(0.35, 0.55), r2 = r1 + Math.max(W, H) * rand(0.1, 0.25) * fast;
      ctx.globalAlpha = rand(0.3, 1) * fast;
      ctx.beginPath();
      ctx.moveTo(vx + Math.cos(ang) * r1, vy + Math.sin(ang) * r1);
      ctx.lineTo(vx + Math.cos(ang) * r2, vy + Math.sin(ang) * r2);
      ctx.stroke();
    }
    ctx.restore();
  }
  // 비네트
  const v = ctx.createRadialGradient(W / 2, H * 0.5, Math.min(W, H) * 0.35, W / 2, H * 0.5, Math.max(W, H) * 0.75);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(20,10,0,0.45)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
  // 번쩍
  if (game.flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${game.flash})`;
    ctx.fillRect(0, 0, W, H);
  }
  // 팝업 글자
  for (const p of game.popups) {
    const t = 1 - p.life / 1.1;
    ctx.save();
    ctx.globalAlpha = clamp(p.life / 0.4, 0, 1);
    ctx.font = `${p.size * (t < 0.15 ? 0.6 + t * 2.7 : 1)}px "Jua", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 6;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#2b1d14';
    const y = H * 0.3 - t * 50;
    ctx.strokeText(p.text, W / 2, y);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, W / 2, y);
    ctx.restore();
  }
}

function render() {
  updateCamera();
  buildShift();
  const env = curEnv();
  ctx.save();
  // 갈림길로 꺾어 들어갈 때 화면이 살짝 기울어짐
  ctx.translate(W / 2, H * 0.6);
  ctx.rotate(game.roll);
  ctx.scale(1.06, 1.06);
  ctx.translate(-W / 2, -H * 0.6);
  if (game.shake > 0) ctx.translate(rand(-1, 1) * game.shake * 14, rand(-1, 1) * game.shake * 10);

  drawWorld(env);

  // 물체를 먼 곳부터 (교수님은 카메라 쪽이라 마지막, 화면에선 플레이어 아래)
  const items = [];
  for (const ob of game.obstacles) if (ob.z < FAR_Z) items.push({ z: ob.z + 0.01, draw: () => drawObstacle3D(ob) });
  for (const pu of game.pickups) if (pu.z < FAR_Z) items.push({ z: pu.z, draw: () => drawPickup(pu) });
  items.push({ z: 0, draw: drawPlayer });
  items.push({ z: -game.prof.dist, draw: drawProfessor });
  items.sort((a, b) => b.z - a.z);
  for (const it of items) it.draw();
  drawParticles();

  drawLighting(env);
  ctx.restore();
  drawScreenFx();
}

/* ---------- 루프 ---------- */
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  render();
  requestAnimationFrame(loop);
}

newGame(false);
requestAnimationFrame(loop);
