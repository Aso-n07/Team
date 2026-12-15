/* =========================================================
 * main.js — 메인 페이지
 *  - 배경 애니메이션 (교수님이 두 학생을 쫓아오는 장면)
 *  - 캐릭터 설정 (남/여, 닉네임) → localStorage 저장
 *  - 최고 기록 표시, 게임 시작 이동
 * ========================================================= */

const GAME_PAGE = 'game.html';

let player = loadPlayer();
let me = null; // 로그인한 유저 (Store.current())

/* ---------- 시간 표시 (게임 화면/게임 오버 화면과 같은 형식) ---------- */
function formatTime(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const m = Math.floor(s / 60);
  const rest = (s % 60).toFixed(1).padStart(4, '0');
  return `${String(m).padStart(2, '0')}:${rest}`;
}

/* ---------- 배경 애니메이션 ---------- */
const bg = document.getElementById('bg-canvas');
const bgCtx = bg.getContext('2d');
const titleCard = document.querySelector('.title-card');
let bgW = 0, bgH = 0;

function resizeBg() {
  const dpr = window.devicePixelRatio || 1;
  bgW = window.innerWidth;
  bgH = window.innerHeight;
  bg.width = bgW * dpr;
  bg.height = bgH * dpr;
  bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resizeBg);
resizeBg();

function renderBg(now) {
  const t = now / 1000;
  const floorY = getFloorY(bgH);
  let scale = Math.max(1.1, Math.min(bgH / 380, 2.2));

  drawHallway(bgCtx, bgW, bgH, t * 180);

  // 교수님과 거리가 살짝 좁혀졌다 벌어졌다 하는 긴장감
  const chase = Math.sin(t * 0.9) * 30;
  // 칠판 오른쪽에 공간이 있으면 그쪽 가운데에서 추격 장면을 보여줌
  let baseX = bgW * 0.5;
  const cardRight = titleCard.getBoundingClientRect().right;
  const free = bgW - cardRight;
  if (free > 460) {
    scale = Math.min(scale, free / 320);
    baseX = cardRight + free / 2 - 10 * scale;
  }
  const other = player.gender === 'male' ? 'female' : 'male';

  drawCharacter(bgCtx, 'professor', baseX - 190 * scale / 1.6 + chase, floorY + 6, { scale: scale * 1.05, t });
  drawCharacter(bgCtx, other, baseX + 40 * scale, floorY + 6, { scale, t: t + 0.13 });
  drawCharacter(bgCtx, player.gender, baseX + 100 * scale, floorY + 6, { scale, t });

  // 교수님 말풍선
  const bx = baseX - 190 * scale / 1.6 + chase;
  const by = floorY - 98 * scale;
  bgCtx.save();
  bgCtx.font = `${Math.round(14 * scale)}px "Jua", sans-serif`;
  const text = Math.floor(t / 2.5) % 2 ? '출석 부른다!!' : '거기 서!!';
  const tw = bgCtx.measureText(text).width + 24;
  bgCtx.fillStyle = '#fff';
  bgCtx.strokeStyle = '#2b2118';
  bgCtx.lineWidth = 3;
  bgCtx.beginPath();
  bgCtx.roundRect(bx - tw / 2, by - 22 * scale, tw, 26 * scale, 10);
  bgCtx.fill();
  bgCtx.stroke();
  bgCtx.fillStyle = '#c62828';
  bgCtx.textAlign = 'center';
  bgCtx.textBaseline = 'middle';
  bgCtx.fillText(text, bx, by - 9 * scale);
  bgCtx.restore();

  requestAnimationFrame(renderBg);
}
requestAnimationFrame(renderBg);

/* ---------- 미리보기 캔버스 ---------- */
function drawPreview(canvas, type, t = 0, running = false) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const scale = canvas.height / 85;
  drawCharacter(ctx, type, canvas.width / 2, canvas.height - 6, { scale, t, running });
}

/* ---------- 메인 화면 플레이어 정보 ---------- */
const previewCanvas = document.getElementById('player-preview');
const nameEl = document.getElementById('player-name');
const bestEl = document.getElementById('best-time');

function updatePlayerInfo() {
  const info = CHARACTERS[player.gender];
  nameEl.textContent = player.name ? `${player.name} (${info.label})` : info.label;
  drawPreview(previewCanvas, player.gender);
  Store.bestTime().then((best) => { bestEl.textContent = formatTime(best); });
}

/* ---------- 로그인 상태 ---------- */
async function refreshAuth() {
  try { me = await Store.current(); } catch (e) { me = null; }
  document.getElementById('btn-login').hidden = !!me;
  document.getElementById('auth-user').hidden = !me;
  if (me) {
    document.getElementById('auth-name').textContent = me.id;
    player = { name: me.id, gender: me.gender };
    savePlayer(player);
  }
  updatePlayerInfo();
}
document.getElementById('btn-logout').addEventListener('click', async () => {
  await Store.logout();
  player = { name: '', gender: player.gender };
  savePlayer(player);
  refreshAuth();
});
refreshAuth();

/* ---------- 모달 공통 ---------- */
function openModal(id) {
  const modal = document.getElementById(id);
  modal.hidden = false;
  const focusTarget = modal.querySelector('input, .btn-primary');
  if (focusTarget) focusTarget.focus();
}
function closeModal(modal) {
  modal.hidden = true;
}
document.querySelectorAll('.modal').forEach((modal) => {
  modal.addEventListener('click', (e) => {
    if (e.target === modal || e.target.hasAttribute('data-close')) closeModal(modal);
  });
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') document.querySelectorAll('.modal:not([hidden])').forEach(closeModal);
});

/* ---------- 캐릭터 설정 ---------- */
const charList = document.getElementById('char-list');
const nameInput = document.getElementById('input-name');
let pendingGender = player.gender;
const cardCanvases = {};

['male', 'female'].forEach((type) => {
  const info = CHARACTERS[type];
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'char-card';
  card.dataset.type = type;
  card.innerHTML = `
    <canvas width="220" height="260"></canvas>
    <span class="char-name">${info.label}</span>
    <span class="char-desc">${info.desc}</span>`;
  card.addEventListener('click', () => selectCard(type));
  charList.appendChild(card);
  cardCanvases[type] = card.querySelector('canvas');
});

function selectCard(type) {
  pendingGender = type;
  charList.querySelectorAll('.char-card').forEach((c) => {
    c.classList.toggle('selected', c.dataset.type === type);
  });
}

// 선택된 캐릭터만 달리는 애니메이션
function animateCards(now) {
  const modal = document.getElementById('modal-character');
  if (!modal.hidden) {
    const t = now / 1000;
    for (const type in cardCanvases) {
      drawPreview(cardCanvases[type], type, t, type === pendingGender);
    }
  }
  requestAnimationFrame(animateCards);
}
requestAnimationFrame(animateCards);

document.getElementById('btn-character').addEventListener('click', () => {
  pendingGender = player.gender;
  selectCard(pendingGender);
  nameInput.value = player.name;
  nameInput.disabled = !!me;
  document.getElementById('name-hint').hidden = !me;
  openModal('modal-character');
});

document.getElementById('btn-save-character').addEventListener('click', () => {
  player = { name: me ? me.id : nameInput.value.trim().slice(0, 10), gender: pendingGender };
  savePlayer(player);
  if (me) Store.setGender(pendingGender);
  updatePlayerInfo();
  closeModal(document.getElementById('modal-character'));
});

nameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') document.getElementById('btn-save-character').click();
});

/* ---------- 게임 방법 / 시작 ---------- */
document.getElementById('btn-howto').addEventListener('click', () => openModal('modal-howto'));

document.getElementById('btn-start').addEventListener('click', () => {
  savePlayer(player);
  location.href = GAME_PAGE;
});
