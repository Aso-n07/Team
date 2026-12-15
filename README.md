# 🏃 학교에서 살아남기

친구랑 수업을 째다 걸린 학생이 되어, 출석부를 든 교수님에게서 최대한 오래 도망치는 웹 게임입니다.

## 실행 방법
별도 설치 없이 `index.html`을 브라우저로 열면 됩니다.

## 폴더 구조
```
index.html        메인 페이지 (타이틀, 로그인 상태, 캐릭터 설정, 랭킹, 게임 방법)
login.html        로그인 / 회원가입 (학생증 콘셉트)
ranking.html      유저별 랭킹 (시상대, 전체 순위, 내 기록)
game.html         게임 화면 (3D 복도 러너, 타이머, 코인, 파워업, 일시정지, 게임 오버)
css/
  common.css      모든 페이지 공용 스타일 (버튼, 색상 변수)
  main.css        메인 페이지 스타일
  game.css        게임 화면 스타일
  pages.css       로그인 / 랭킹 페이지 스타일
js/
  characters.js   캐릭터 데이터 + drawCharacter() 그리기 함수 (공용)
  scene.js        학교 복도 배경 drawHallway() (공용)
  main.js         메인 페이지 동작
  store.js        계정 + 기록 + 랭킹 저장 (★ Supabase 연결 지점)
  login.js        로그인 페이지 동작
  ranking.js      랭킹 페이지 동작
  obstacles.js    장애물 3D 모델 (책 더미, 왕연필, 의자, 컴퓨터 책상, 출석 체크 현수막, 급식 카트)
  sound.js        효과음 + 배경음악 (WebAudio 합성, 파일 없음)
  game.js         게임 화면 (3D 복도, 조작, 충돌, 교수님 추격, 코인/파워업, 교시·시간대, 이펙트)
```

## 게임 규칙
| 조작 | 키 | 모바일 |
|---|---|---|
| 레인 이동 | ← → | 좌우 스와이프 |
| 점프 | ↑ / Space | 위로 스와이프, 탭 |
| 슬라이드 | ↓ | 아래로 스와이프 |
| 일시정지 | P / Esc | II 버튼 |

| 장애물 | 피하는 법 |
|---|---|
| 책 더미, 왕연필, 의자 | 점프 또는 레인 이동 |
| 출석 체크 현수막 | 슬라이드 또는 레인 이동 |
| 컴퓨터 책상 | 레인 이동만 가능 (정면 충돌 시 바로 게임 오버) |
| 급식 카트 (⚠ 경고 후 돌진) | 레인 이동만 가능 |
| 문에서 튀어나오는 옆 반 교수님 (문 앞 ! 경고) | 레인 이동만 가능, 가끔 가운데 레인까지 걸어 나옴 |

| 아이템 | 효과 |
|---|---|
| A+ 코인 | 점수 (게임 오버 화면에 표시) |
| 에너지 드링크 | 5초 동안 무적 + 질주, 부딪힌 장애물은 부서짐 |
| 공결서 | 한 번 부딪혀도 방어 |

- 한 번 넘어지면 6초 동안 교수님이 바짝 붙고, 그 사이 또 넘어지면 게임 오버
- 25초마다 교시가 바뀌며 속도 UP, 조명이 아침 → 점심 → 노을 → 밤으로 변함
- 갈림길: 복도가 Y자로 갈라지며 3레인 → 2레인. 왼쪽/오른쪽 레인을 골라 들어가면 계속 진행, 가운데 레인으로 가면 가운데 벽에 부딪혀 잡힘
  (양옆 노란 표지판 + 바닥 빨간 줄무늬로 미리 알려 줌, 고른 쪽 복도로 꺾어 들어가며 화면이 기울어짐. 무적 중엔 가까운 쪽으로 자동으로 들어감)
- 잡혔을 때 A+가 100개 이상이면 100개를 내고 이어하기 가능 (8초 안에 선택, 이어하면 3초 무적)
- `M` 키로 소리 켜기/끄기, `P`/`Esc`로 일시정지

## 로그인 / 랭킹 — Supabase 연결 안내
화면 코드(`login.js`, `ranking.js`, `main.js`, `game.js`)는 데이터를 직접 다루지 않고 `js/store.js`의 `Store` 함수만 불러요.
지금은 임시로 브라우저 localStorage에 저장하고, **Supabase로 바꿀 때는 `store.js` 안쪽만 고치면 됩니다.**

| 함수 (모두 async) | 하는 일 | 돌려주는 값 |
|---|---|---|
| `Store.signup(id, pw, gender)` | 회원가입 + 로그인 | `User` |
| `Store.login(id, pw)` | 로그인 | `User` |
| `Store.logout()` | 로그아웃 | - |
| `Store.current()` | 로그인한 유저 | `User` 또는 `null` |
| `Store.setGender(gender)` | 캐릭터(남/여) 변경 | - |
| `Store.recordRun({ time, coins, stage })` | 게임 한 판 결과 저장 | `{ guest, isNewBest, prevBest, rank, total }` |
| `Store.ranking('time' \| 'coins')` | 유저별 최고 기록 순위 | `User[]` (정렬됨) |
| `Store.bestTime()` | 현재 유저(게스트)의 최고 버틴 시간 | 초 |

`User` 모양: `{ id, gender, createdAt, best: { time, coins, stage, at } | null, bestCoins, plays, totalTime, lastAt, history: [...] }`
(자세한 설명은 `store.js` 맨 위 주석). 실패하면 화면에 보여줄 한국어 메시지로 `throw new Error(...)` 하면 돼요.
로그인 페이지 아래의 "연습용 로그인이라 이 브라우저에만 저장돼요" 문구는 Supabase 연결 후 지워 주세요.

## 공용 데이터 (localStorage)
| 키 | 내용 | 예시 |
|---|---|---|
| `surviveSchool.player` | 선택한 캐릭터 | `{"name":"철수","gender":"male"}` |
| `surviveSchool.bestTime` | 게스트 최고 기록 (초) | `83.4` |
| `surviveSchool.users` / `surviveSchool.session` | 임시 계정·기록 저장 (Supabase 연결 전까지) | |
| `surviveSchool.muted` | 소리 끔 여부 | `1` |

## 공용 함수
- `loadPlayer()` / `savePlayer(player)` — 캐릭터 설정 불러오기/저장
- `drawCharacter(ctx, type, x, y, { scale, t, running, facing })` — 옆모습, `type`: `male`, `female`, `professor`
- `drawCharacterBack(ctx, type, x, y, { sx, sy, t, state })` — 뒷모습 (게임 화면), `state`: `run`, `jump`, `slide`, `stumble`
- `OBSTACLES[type].draw(R, x, z, t)` — 장애물 3D 모델 (R은 game.js의 3D 그리기 도구)
- `Sound.play(name)` / `Sound.music(on)` — 효과음/배경음악
- `drawHallway(ctx, width, height, offset)` / `getFloorY(height)` — 스크롤되는 복도 배경

## 역할 분담
- 게임 화면 (배경, 장애물, 타이머)
- 게임 오버 화면 (게임 오버 문구, 버틴 시간)
- 게임 캐릭터 및 캐릭터 설정 (남자, 여자)
- 메인 페이지
