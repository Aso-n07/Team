/* =========================================================
 * scene.js — 학교 복도 배경 (공용)
 * 메인 화면 배경과 게임 화면 배경에서 함께 사용합니다.
 *
 *   drawHallway(ctx, width, height, offset)
 *     offset : 왼쪽으로 스크롤된 거리(px). 값이 커질수록 앞으로 달리는 느낌.
 *   getFloorY(height) : 캐릭터가 서는 바닥 높이
 * ========================================================= */

const SCENE_TILE = 360; // 배경 한 칸(창문+사물함+교실문)의 폭

function getFloorY(height) {
  return Math.round(height * 0.8);
}

function drawHallway(ctx, width, height, offset = 0) {
  const floorY = getFloorY(height);

  // 벽
  const wall = ctx.createLinearGradient(0, 0, 0, floorY);
  wall.addColorStop(0, '#fdf3dc');
  wall.addColorStop(1, '#f3e2bd');
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, width, floorY);

  // 천장 몰딩
  ctx.fillStyle = '#e6d3a8';
  ctx.fillRect(0, 0, width, height * 0.05);

  // 반복되는 벽 요소들 (패럴랙스 없이 바닥과 같은 속도)
  const start = -((offset % SCENE_TILE) + SCENE_TILE) % SCENE_TILE;
  const tileIndexBase = Math.floor(offset / SCENE_TILE);
  for (let x = start, i = 0; x < width + SCENE_TILE; x += SCENE_TILE, i++) {
    _drawWallTile(ctx, x, floorY, height, tileIndexBase + i);
  }

  // 걸레받이
  ctx.fillStyle = '#8d6e63';
  ctx.fillRect(0, floorY - 10, width, 10);

  // 바닥
  const floor = ctx.createLinearGradient(0, floorY, 0, height);
  floor.addColorStop(0, '#c9a27a');
  floor.addColorStop(1, '#a87f58');
  ctx.fillStyle = floor;
  ctx.fillRect(0, floorY, width, height - floorY);

  // 바닥 타일 줄
  ctx.strokeStyle = 'rgba(90,60,30,0.25)';
  ctx.lineWidth = 2;
  const tile = 60;
  const fStart = -((offset % tile) + tile) % tile;
  for (let x = fStart; x < width + tile; x += tile) {
    ctx.beginPath();
    ctx.moveTo(x, floorY);
    ctx.lineTo(x - 30, height);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(0, floorY + (height - floorY) * 0.45);
  ctx.lineTo(width, floorY + (height - floorY) * 0.45);
  ctx.stroke();
}

function _drawWallTile(ctx, x, floorY, height, index) {
  const top = height * 0.12;

  // 창문
  const winW = 110, winH = floorY * 0.32;
  ctx.fillStyle = '#7b5e3c';
  ctx.fillRect(x + 20, top, winW, winH);
  const sky = ctx.createLinearGradient(0, top, 0, top + winH);
  sky.addColorStop(0, '#9fd8ff');
  sky.addColorStop(1, '#d9f1ff');
  ctx.fillStyle = sky;
  ctx.fillRect(x + 26, top + 6, winW - 12, winH - 12);
  ctx.fillStyle = '#7b5e3c';
  ctx.fillRect(x + 20 + winW / 2 - 3, top, 6, winH);
  // 창밖 구름
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.arc(x + 55, top + winH * 0.45, 10, 0, Math.PI * 2);
  ctx.arc(x + 68, top + winH * 0.4, 13, 0, Math.PI * 2);
  ctx.arc(x + 82, top + winH * 0.47, 9, 0, Math.PI * 2);
  ctx.fill();

  // 사물함 3칸
  const lockTop = floorY - floorY * 0.42;
  const lockH = floorY * 0.42 - 10;
  const lockColors = ['#4f8fd6', '#4a86c9', '#5499e0'];
  for (let k = 0; k < 3; k++) {
    const lx = x + 15 + k * 40;
    ctx.fillStyle = lockColors[(index + k) % 3];
    ctx.fillRect(lx, lockTop, 38, lockH);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (let v = 0; v < 3; v++) ctx.fillRect(lx + 8, lockTop + 10 + v * 6, 22, 2);
    ctx.fillStyle = '#d7dde5';
    ctx.fillRect(lx + 29, lockTop + lockH * 0.5, 4, 12);
  }

  // 교실 문
  const doorX = x + 175, doorW = 92, doorTop = floorY * 0.3;
  ctx.fillStyle = '#5d4037';
  ctx.fillRect(doorX - 6, doorTop - 6, doorW + 12, floorY - doorTop - 4);
  ctx.fillStyle = '#a1887f';
  ctx.fillRect(doorX, doorTop, doorW, floorY - doorTop - 10);
  ctx.fillStyle = '#d6f0ff';
  ctx.fillRect(doorX + 14, doorTop + 16, doorW - 28, 46);
  ctx.fillStyle = '#ffd54f';
  ctx.beginPath();
  ctx.arc(doorX + doorW - 14, doorTop + (floorY - doorTop) * 0.55, 5, 0, Math.PI * 2);
  ctx.fill();

  // 교실 팻말
  ctx.fillStyle = '#2e7d32';
  ctx.fillRect(doorX + 10, doorTop - 38, doorW - 20, 24);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 13px "Jua", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const room = 100 + ((index % 9) + 9) % 9 + 1;
  ctx.fillText(`강의실 ${room}`, doorX + doorW / 2, doorTop - 26);

  // 게시판 포스터
  ctx.fillStyle = '#fff8e1';
  ctx.fillRect(x + 290, top + 20, 46, 60);
  ctx.fillStyle = '#e53935';
  ctx.fillRect(x + 312, top + 14, 6, 10);
  ctx.fillStyle = '#90a4ae';
  for (let l = 0; l < 4; l++) ctx.fillRect(x + 297, top + 34 + l * 10, 32 - l * 4, 3);
}
