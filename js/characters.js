/* =========================================================
 * characters.js — 캐릭터 데이터 & 그리기 (공용)
 * 메인 화면(미리보기)과 게임 화면에서 함께 사용합니다.
 *
 *   drawCharacter(ctx, type, x, y, options)
 *     type    : 'male' | 'female' | 'professor'
 *     x, y    : 캐릭터 발바닥 중앙 좌표
 *     options : { scale = 1, t = 0(달리기 애니메이션 시간), running = true, facing = 1 }
 * ========================================================= */

const CHARACTERS = {
  male: {
    id: 'male',
    label: '남학생',
    desc: '출석은 0점, 달리기는 100점. 체육복이 교복인 남학생.',
    colors: {
      skin: '#f6c99f', hair: '#2b2118', top: '#3d7be0', topDark: '#2c5fb5',
      bottom: '#2a3350', shoe: '#e9edf3', bag: '#e2513b',
    },
  },
  female: {
    id: 'female',
    label: '여학생',
    desc: '과제는 내일의 나에게. 포니테일 휘날리며 달리는 여학생.',
    colors: {
      skin: '#f8d2b0', hair: '#6b3d22', top: '#f06292', topDark: '#c94a76',
      bottom: '#3b3f6b', shoe: '#2d2d2d', bag: '#ffd54f',
    },
  },
  professor: {
    id: 'professor',
    label: '교수님',
    desc: '출석부를 든 추격자.',
    colors: {
      skin: '#eebd93', hair: '#b9b9b9', top: '#6d4c41', topDark: '#4e342e',
      bottom: '#4e342e', shoe: '#1e1e1e', tie: '#c62828', book: '#2e7d32',
    },
  },
  // 문에서 튀어나오는 다른 교수님 (장애물)
  professor2: {
    id: 'professor2',
    label: '옆 반 교수님',
    desc: '교실 문을 박차고 튀어나오는 교수님.',
    colors: {
      skin: '#f1c8a0', hair: '#3e2723', top: '#283593', topDark: '#1a237e',
      bottom: '#1a237e', shoe: '#111111', tie: '#ffb300', book: '#c62828',
    },
  },
};

const PLAYER_STORAGE_KEY = 'surviveSchool.player';

/** 저장된 플레이어 설정 불러오기 (없으면 기본값) */
function loadPlayer() {
  try {
    const saved = JSON.parse(localStorage.getItem(PLAYER_STORAGE_KEY));
    if (saved && CHARACTERS[saved.gender]) return saved;
  } catch (e) { /* 무시 */ }
  return { name: '', gender: 'male' };
}

/** 플레이어 설정 저장 */
function savePlayer(player) {
  try { localStorage.setItem(PLAYER_STORAGE_KEY, JSON.stringify(player)); } catch (e) { /* 저장 불가 환경 */ }
}

/* ---------- 내부 그리기 도우미 ---------- */
function _rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fill();
}

// (px, py)에서 아래 방향(0rad)을 기준으로 angle만큼 회전한 팔/다리
function _limb(ctx, px, py, angle, len, w, color, endColor) {
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  _rr(ctx, -w / 2, 0, w, len, w / 2);
  if (endColor) {
    ctx.fillStyle = endColor;
    _rr(ctx, -w / 2 - 1, len - 4, w + 6, 5, 2); // 신발
  }
  ctx.restore();
}

function _circle(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/* ---------- 학생 ---------- */
function _drawStudent(ctx, c, isFemale, swing, bob) {
  const hipY = -22 + bob;

  // 뒷팔 / 뒷다리
  _limb(ctx, -1, -40 + bob, swing * 0.9, 17, 6, c.topDark);
  _limb(ctx, -2, hipY, -swing, 22, 7, isFemale ? c.skin : c.bottom, c.shoe);

  // 여학생: 뒤로 늘어진 머리 + 포니테일
  if (isFemale) {
    ctx.fillStyle = c.hair;
    _rr(ctx, -10, -60 + bob, 10, 22, 5);
    ctx.save();
    ctx.translate(-10, -60 + bob);
    ctx.rotate(-0.5 - Math.abs(swing) * 0.4);
    _rr(ctx, -5, 0, 9, 20, 4.5);
    ctx.restore();
  }

  // 가방
  ctx.fillStyle = c.bag;
  _rr(ctx, -16, -43 + bob, 9, 19, 3);

  // 앞다리
  _limb(ctx, 2, hipY, swing, 22, 7, isFemale ? c.skin : c.bottom, c.shoe);

  // 몸통
  ctx.fillStyle = c.top;
  _rr(ctx, -9, -45 + bob, 18, 25, 6);
  // 가방 끈
  ctx.fillStyle = c.topDark;
  ctx.fillRect(-6, -44 + bob, 3, 20);

  // 치마 / 바지 허리
  ctx.fillStyle = c.bottom;
  if (isFemale) {
    ctx.beginPath();
    ctx.moveTo(-9, -24 + bob);
    ctx.lineTo(9, -24 + bob);
    ctx.lineTo(13, -13 + bob);
    ctx.lineTo(-13, -13 + bob);
    ctx.closePath();
    ctx.fill();
  } else {
    _rr(ctx, -9, -25 + bob, 18, 6, 2);
  }

  // 머리
  const hx = 2, hy = -56 + bob;
  _circle(ctx, hx, hy, 11, c.skin);
  // 머리카락
  ctx.fillStyle = c.hair;
  ctx.beginPath();
  ctx.arc(hx, hy - 1, 11.8, Math.PI * 0.92, Math.PI * 2.08);
  ctx.closePath();
  ctx.fill();
  if (isFemale) {
    _rr(ctx, hx - 12, hy - 4, 7, 16, 3); // 옆머리
  } else {
    // 삐죽 앞머리
    ctx.beginPath();
    ctx.moveTo(hx + 4, hy - 8);
    ctx.lineTo(hx + 14, hy - 5);
    ctx.lineTo(hx + 6, hy - 2);
    ctx.closePath();
    ctx.fill();
  }
  // 눈, 볼, 입
  _circle(ctx, hx + 6, hy + 1, 1.7, '#222');
  _circle(ctx, hx + 7, hy + 6, 2.3, 'rgba(255,120,120,0.45)');
  ctx.strokeStyle = '#7a3e2a';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(hx + 7, hy + 5, 2.5, 0.2, Math.PI * 0.8);
  ctx.stroke();

  // 앞팔 + 손
  _limb(ctx, 1, -40 + bob, -swing * 0.9, 17, 6, c.top);
  ctx.save();
  ctx.translate(1, -40 + bob);
  ctx.rotate(-swing * 0.9);
  _circle(ctx, 0, 18, 3.4, c.skin);
  ctx.restore();
}

/* ---------- 교수님 ---------- */
function _drawProfessor(ctx, c, swing, bob) {
  const hipY = -26 + bob;

  _limb(ctx, -1, -48 + bob, swing * 0.8, 20, 7, c.topDark);
  _limb(ctx, -2, hipY, -swing, 26, 8, c.bottom, c.shoe);
  _limb(ctx, 2, hipY, swing, 26, 8, c.bottom, c.shoe);

  // 정장 몸통
  ctx.fillStyle = c.top;
  _rr(ctx, -12, -54 + bob, 24, 30, 7);
  // 셔츠 + 넥타이
  ctx.fillStyle = '#f5f5f5';
  ctx.beginPath();
  ctx.moveTo(3, -54 + bob);
  ctx.lineTo(11, -54 + bob);
  ctx.lineTo(8, -42 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = c.tie;
  _rr(ctx, 6, -52 + bob, 3, 13, 1);

  // 머리 (대머리 + 옆머리)
  const hx = 2, hy = -66 + bob;
  _circle(ctx, hx, hy, 12, c.skin);
  ctx.fillStyle = c.hair;
  _rr(ctx, hx - 13, hy - 5, 7, 12, 3);
  // 안경
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(hx + 3, hy - 2, 7, 5);
  ctx.beginPath();
  ctx.moveTo(hx + 3, hy);
  ctx.lineTo(hx - 4, hy - 1);
  ctx.stroke();
  _circle(ctx, hx + 7, hy + 0.5, 1.4, '#222');
  // 화난 눈썹
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(hx + 3, hy - 6);
  ctx.lineTo(hx + 10, hy - 3);
  ctx.stroke();
  // 콧수염
  ctx.fillStyle = c.hair;
  _rr(ctx, hx + 6, hy + 5, 8, 3, 1.5);

  // 앞팔 + 출석부
  ctx.save();
  ctx.translate(1, -48 + bob);
  ctx.rotate(-1.1);
  ctx.fillStyle = c.top;
  _rr(ctx, -3.5, 0, 7, 20, 3.5);
  _circle(ctx, 0, 21, 3.6, c.skin);
  ctx.fillStyle = c.book;
  ctx.fillRect(-6, 20, 12, 15);
  ctx.fillStyle = '#fff';
  ctx.fillRect(-4, 23, 8, 2);
  ctx.restore();
}

/** 캐릭터 그리기 (공용 API) */
function drawCharacter(ctx, type, x, y, options = {}) {
  const { scale = 1, t = 0, running = true, facing = 1 } = options;
  const data = CHARACTERS[type] || CHARACTERS.male;
  const isProf = type.startsWith('professor');
  const speed = isProf ? 9 : 12;
  const swing = running ? Math.sin(t * speed) * 0.7 : 0;
  const bob = running ? -Math.abs(Math.cos(t * speed)) * 2.5 : 0;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale * facing, scale);

  // 그림자
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath();
  ctx.ellipse(0, 1, 16, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  if (isProf) _drawProfessor(ctx, data.colors, swing, bob);
  else _drawStudent(ctx, data.colors, type === 'female', swing, bob);

  ctx.restore();
}

/* =========================================================
 * 뒷모습 (게임 화면용 — 카메라가 캐릭터 뒤 위쪽에서 따라감)
 *
 *   drawCharacterBack(ctx, type, x, y, options)
 *     options : { sx, sy (가로/세로 배율), t (애니메이션 시간),
 *                 state = 'run' | 'jump' | 'slide' | 'stumble' }
 *   발바닥 중앙이 (x, y). 키는 70 단위.
 * ========================================================= */
const OUTLINE = '#2b1d14';

function _rrPath(ctx, x, y, w, h, r) {
  r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function _box(ctx, x, y, w, h, r, fill) {
  _rrPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.stroke();
}
function _dot(ctx, x, y, r, fill, stroke = true) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) ctx.stroke();
}

// 다리: lift(0~1)만큼 발이 뒤로 차올라 신발 밑창이 보임
function _legBack(ctx, side, lift, legColor, shoe, sole, hipY) {
  const x = side * 5.5;
  const footY = -lift * 15;
  _box(ctx, x - 4, hipY, 8, footY - hipY - 3, 3.5, legColor);
  if (lift > 0.25) {
    // 밑창
    _box(ctx, x - 5, footY - 9, 10, 11, 4.5, sole);
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.moveTo(x - 3, footY - 6 + i * 3); ctx.lineTo(x + 3, footY - 6 + i * 3); ctx.stroke();
    }
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2;
  } else {
    _box(ctx, x - 5, footY - 6, 10, 6.5, 3, shoe);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(x - 3.5, footY - 5, 7, 1.5);
  }
}

function _armBack(ctx, side, angle, len, sleeve, skin) {
  ctx.save();
  ctx.translate(side * 12.5, -52);
  ctx.rotate(angle);
  _box(ctx, -3.8, 0, 7.6, len * 0.62, 3.5, sleeve);
  _box(ctx, -3, len * 0.55, 6, len * 0.4, 3, skin);
  _dot(ctx, 0, len, 3.8, skin);
  ctx.restore();
}

function drawCharacterBack(ctx, type, x, y, o = {}) {
  const sx = o.sx ?? o.scale ?? 1;
  const sy = o.sy ?? sx;
  const t = o.t || 0;
  const state = o.state || 'run';
  const lean = o.lean || 0;
  const c = (CHARACTERS[type] || CHARACTERS.male).colors;
  const isProf = type === 'professor';
  const isFemale = type === 'female';
  const ph = t * (isProf ? 11 : 14);

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(sx, sy);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = 2;
  ctx.strokeStyle = OUTLINE;
  if (lean) ctx.rotate(lean);   // 커브에서 몸 기울이기

  if (state === 'slide') ctx.scale(1.18, 0.6);
  if (state === 'stumble') ctx.rotate(Math.sin(t * 28) * 0.16);
  if (isProf) ctx.scale(1.12, 1.12);

  // 달리기 위아래 흔들림
  const bob = state === 'run' ? -Math.abs(Math.sin(ph)) * 2.5 : 0;
  ctx.translate(0, bob);

  // ---------- 다리 ----------
  const legColor = isFemale ? c.skin : c.bottom;
  const sole = isProf ? '#5d4037' : '#dfe4ea';
  let liftL = Math.max(0, Math.sin(ph)), liftR = Math.max(0, Math.sin(ph + Math.PI));
  if (state === 'jump') { liftL = 0.7; liftR = 0.55; }
  if (state === 'slide') { liftL = 0; liftR = 0; }
  _legBack(ctx, -1, liftL, legColor, c.shoe, sole, -30);
  _legBack(ctx, 1, liftR, legColor, c.shoe, sole, -30);
  if (isFemale) {
    // 무릎 양말
    ctx.fillStyle = '#fff';
    ctx.fillRect(-9, -12 - liftL * 15, 7, 4);
    ctx.fillRect(2, -12 - liftR * 15, 7, 4);
  }

  // ---------- 팔 ----------
  let swing = state === 'run' ? Math.sin(ph) : 0;
  let aL = 0.18 + swing * 0.25, aR = -0.18 + swing * 0.25;
  let lenL = 21 + swing * 4, lenR = 21 - swing * 4;
  if (state === 'jump') { aL = 2.5; aR = -2.5; lenL = lenR = 21; }
  if (state === 'slide') { aL = 1.3; aR = -1.3; lenL = lenR = 22; }
  if (state === 'stumble') { aL = 2.2 + Math.sin(t * 30) * 0.4; aR = -2.2 - Math.sin(t * 30) * 0.4; }

  if (isProf) {
    _armBack(ctx, -1, aL, lenL, c.top, c.skin);
  } else {
    _armBack(ctx, -1, aL, lenL, c.top, c.skin);
    _armBack(ctx, 1, aR, lenR, c.top, c.skin);
  }

  // ---------- 하의 ----------
  if (isFemale) {
    ctx.beginPath();
    ctx.moveTo(-11, -36); ctx.lineTo(11, -36); ctx.lineTo(15, -22); ctx.lineTo(-15, -22);
    ctx.closePath();
    ctx.fillStyle = c.bottom; ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1.2;
    for (const px of [-6, 0, 6]) { ctx.beginPath(); ctx.moveTo(px, -35); ctx.lineTo(px * 1.3, -23); ctx.stroke(); }
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2;
  } else {
    _box(ctx, -11.5, -38, 23, 11, 4, c.bottom);
  }

  // ---------- 몸통 ----------
  if (isProf) {
    _box(ctx, -15, -58, 30, 30, 9, c.top);
    ctx.fillStyle = c.topDark;
    ctx.fillRect(-1, -42, 2, 14);               // 뒤트임
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(-13, -56, 8, 26);
    // 셔츠 깃
    ctx.beginPath();
    ctx.moveTo(-6, -59); ctx.lineTo(6, -59); ctx.lineTo(0, -54);
    ctx.closePath(); ctx.fillStyle = '#f5f5f5'; ctx.fill(); ctx.stroke();
  } else {
    _box(ctx, -12.5, -56, 25, 22, 8, c.top);
    ctx.fillStyle = c.topDark;
    ctx.fillRect(-12, -37, 24, 3);
  }

  // ---------- 머리 ----------
  const hy = isProf ? -70 : -67;
  _box(ctx, -4, hy + 8, 8, 6, 2, c.skin);      // 목
  _dot(ctx, -12.5, hy + 2, 3.4, c.skin);       // 귀
  _dot(ctx, 12.5, hy + 2, 3.4, c.skin);

  if (isProf) {
    _dot(ctx, 0, hy, 12.8, c.skin);
    // 반짝이는 정수리
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath(); ctx.ellipse(-4, hy - 6, 4, 2.4, -0.5, 0, Math.PI * 2); ctx.fill();
    // 회색 뒷머리 띠 + 옆머리
    ctx.beginPath();
    ctx.arc(0, hy, 13, 0.08 * Math.PI, 0.92 * Math.PI);
    ctx.arc(0, hy - 4, 11, 0.85 * Math.PI, 0.15 * Math.PI, true);
    ctx.closePath();
    ctx.fillStyle = c.hair; ctx.fill(); ctx.stroke();
    _dot(ctx, -12, hy - 1, 4.5, c.hair);
    _dot(ctx, 12, hy - 1, 4.5, c.hair);
  } else {
    if (isFemale) {
      // 긴 옆머리
      _box(ctx, -13, hy - 2, 7, 18, 3.5, c.hair);
      _box(ctx, 6, hy - 2, 7, 18, 3.5, c.hair);
    }
    _dot(ctx, 0, hy, 12.8, c.hair);
    // 머리 하이라이트
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, hy, 9, 1.15 * Math.PI, 1.55 * Math.PI); ctx.stroke();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2;
    if (isFemale) {
      // 포니테일
      const sway = Math.sin(ph) * 0.4 + (state === 'jump' ? -0.6 : 0);
      ctx.save();
      ctx.translate(0, hy - 6);
      ctx.rotate(sway);
      ctx.beginPath();
      ctx.moveTo(-4, 0);
      ctx.quadraticCurveTo(-8, 14, -2, 26);
      ctx.quadraticCurveTo(3, 30, 4, 22);
      ctx.quadraticCurveTo(7, 10, 4, 0);
      ctx.closePath();
      ctx.fillStyle = c.hair; ctx.fill(); ctx.stroke();
      ctx.restore();
      _box(ctx, -4.5, hy - 9, 9, 5, 2.5, '#ff4081'); // 곱창 머리끈
    } else {
      // 정수리 삐침머리
      ctx.beginPath();
      ctx.moveTo(-4, hy - 11); ctx.lineTo(0, hy - 20); ctx.lineTo(2, hy - 12);
      ctx.lineTo(6, hy - 17); ctx.lineTo(6, hy - 10);
      ctx.fillStyle = c.hair; ctx.fill(); ctx.stroke();
    }
  }

  // ---------- 책가방 / 출석부 ----------
  if (isProf) {
    ctx.save();
    ctx.translate(12.5, -52);
    ctx.rotate(-2.75 + Math.sin(ph * 0.6) * 0.3);
    _box(ctx, -3.8, 0, 7.6, 14, 3.5, c.top);
    _box(ctx, -3, 12, 6, 9, 3, c.skin);
    _dot(ctx, 0, 22, 3.8, c.skin);
    ctx.rotate(Math.PI);
    _box(ctx, -11, -40, 22, 17, 2, c.book);
    ctx.fillStyle = '#fff';
    ctx.fillRect(-9, -37.5, 18, 10);
    ctx.fillStyle = '#1b5e20';
    ctx.font = '7px "Jua", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('출석부', 0, -32.3);
    ctx.restore();
  } else {
    // 어깨끈
    _box(ctx, -10, -57, 5, 8, 2, '#37474f');
    _box(ctx, 5, -57, 5, 8, 2, '#37474f');
    // 가방 본체
    _box(ctx, -11.5, -54, 23, 25, 7, c.bag);
    // 손잡이
    ctx.beginPath(); ctx.arc(0, -54, 4, Math.PI, 0); ctx.stroke();
    // 앞주머니 + 지퍼
    _box(ctx, -8.5, -42, 17, 11, 4, 'rgba(0,0,0,0.15)');
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.arc(0, -36, 9, 1.15 * Math.PI, 1.85 * Math.PI); ctx.stroke();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2;
    // 열쇠고리 (흔들림)
    const kc = Math.sin(ph + 1) * 0.5;
    ctx.save();
    ctx.translate(5, -38);
    ctx.rotate(kc);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 5); ctx.stroke();
    ctx.lineWidth = 1.5;
    _dot(ctx, 0, 8, 3.2, isFemale ? '#80deea' : '#ffeb3b');
    ctx.restore();
    // 가방 하이라이트
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.fillRect(-8, -51, 3, 8);
  }

  ctx.restore();
}
