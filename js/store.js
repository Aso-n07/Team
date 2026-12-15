/* =========================================================
 * store.js — 계정(로그인) + 기록 + 랭킹 저장소 (공용)
 *
 * ★ Supabase 연결 담당자에게
 *   화면(login.js, ranking.js, main.js, game.js)은 아래 함수만 사용합니다.
 *   모든 함수는 async(Promise)이므로, 함수 이름·인자·돌려주는 모양만 지키고
 *   안쪽을 Supabase 호출로 바꾸면 화면 코드는 고칠 필요가 없어요.
 *   지금은 임시로 브라우저 localStorage에 저장합니다.
 *
 *   await Store.signup(id, pw, gender)        회원가입 + 자동 로그인 → User
 *   await Store.login(id, pw)                 로그인 → User
 *   await Store.logout()
 *   await Store.current()                     로그인한 유저 → User | null
 *   await Store.setGender(gender)             캐릭터(남/여) 변경
 *   await Store.recordRun({ time, coins, stage })
 *        게임 한 판 결과 저장 → { guest, isNewBest, prevBest, rank?, total? }
 *   await Store.ranking('time' | 'coins')     유저별 최고 기록 순위 → User[]
 *   await Store.bestTime()                    현재 유저(또는 게스트)의 최고 버틴 시간(초)
 *
 *   User = { id, gender: 'male'|'female', createdAt,
 *            best: { time, coins, stage, at } | null,   // 버틴 시간이 가장 긴 판
 *            bestCoins, plays, totalTime, lastAt,
 *            history: [{ time, coins, stage, at }, ...]  // 최근 판 (최신 순) }
 *   time = 초(소수 1자리), stage = 0부터 (0 → 1교시), at = 밀리초 타임스탬프
 *   실패 시에는 화면에 보여줄 한국어 메시지를 담은 Error를 throw 하면 됩니다.
 *
 * ※ 임시 저장 방식은 연습용이라 이 브라우저 안에만 저장돼요.
 * ========================================================= */

const Store = (() => {
  const USERS_KEY = 'surviveSchool.users';
  const SESSION_KEY = 'surviveSchool.session';
  const GUEST_BEST_KEY = 'surviveSchool.bestTime';
  const HISTORY_MAX = 20;
  const ID_RE = /^[가-힣a-zA-Z0-9_]{2,10}$/;

  // localStorage를 못 쓰는 환경에서는 메모리에 임시 저장
  const memory = {};
  function read(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v == null ? fallback : JSON.parse(v);
    } catch (e) {
      return key in memory ? memory[key] : fallback;
    }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { memory[key] = value; }
  }

  async function hash(pw, salt) {
    const text = `${salt}:${pw}`;
    if (window.crypto && crypto.subtle && window.TextEncoder) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    // 예비용 간단 해시
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(16);
  }
  function makeSalt() {
    return Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  const users = () => read(USERS_KEY, {});
  const keyOf = (id) => String(id).trim().toLowerCase();

  // 화면에 보여줄 정보만 (비밀번호 해시 제외)
  function pub(u) {
    if (!u) return null;
    return {
      id: u.id, gender: u.gender, createdAt: u.createdAt,
      best: u.best, bestCoins: u.bestCoins, plays: u.plays,
      totalTime: u.totalTime, history: u.history.slice(), lastAt: u.lastAt || null,
    };
  }

  function validate(id, pw) {
    if (!ID_RE.test(id)) throw new Error('아이디는 2~10자의 한글, 영문, 숫자, _ 만 쓸 수 있어요.');
    if (!pw || pw.length < 4) throw new Error('비밀번호는 4자 이상이어야 해요.');
  }

  async function signup(id, pw, gender = 'male') {
    id = String(id).trim();
    validate(id, pw);
    const all = users();
    const key = keyOf(id);
    if (all[key]) throw new Error('이미 있는 아이디예요. 다른 아이디를 써 주세요.');
    const salt = makeSalt();
    all[key] = {
      id, salt, pw: await hash(pw, salt),
      gender: gender === 'female' ? 'female' : 'male',
      createdAt: Date.now(),
      best: null, bestCoins: 0, plays: 0, totalTime: 0, history: [], lastAt: null,
    };
    write(USERS_KEY, all);
    write(SESSION_KEY, key);
    return pub(all[key]);
  }

  async function login(id, pw) {
    const all = users();
    const u = all[keyOf(id)];
    if (!u || (await hash(pw, u.salt)) !== u.pw) throw new Error('아이디 또는 비밀번호가 맞지 않아요.');
    write(SESSION_KEY, keyOf(id));
    return pub(u);
  }

  async function logout() { write(SESSION_KEY, null); }

  async function current() {
    const key = read(SESSION_KEY, null);
    return key ? pub(users()[key]) : null;
  }

  async function setGender(gender) {
    const key = read(SESSION_KEY, null);
    const all = users();
    if (!key || !all[key]) return;
    all[key].gender = gender;
    write(USERS_KEY, all);
  }

  async function ranking(by = 'time') {
    const list = Object.values(users()).filter((u) => u.plays > 0 && u.best).map(pub);
    if (by === 'coins') list.sort((a, b) => b.bestCoins - a.bestCoins || b.best.time - a.best.time);
    else list.sort((a, b) => b.best.time - a.best.time || b.bestCoins - a.bestCoins);
    return list;
  }

  async function bestTime() {
    const me = await current();
    if (me) return me.best ? me.best.time : 0;
    return Number(read(GUEST_BEST_KEY, 0)) || 0;
  }

  async function recordRun({ time, coins = 0, stage = 0 }) {
    const run = { time: Math.round(time * 10) / 10, coins, stage, at: Date.now() };
    const key = read(SESSION_KEY, null);
    const all = users();
    const u = key && all[key];

    if (!u) {
      const prev = Number(read(GUEST_BEST_KEY, 0)) || 0;
      const isNewBest = run.time > prev;
      if (isNewBest) write(GUEST_BEST_KEY, run.time);
      return { guest: true, isNewBest, prevBest: prev };
    }

    const prev = u.best ? u.best.time : 0;
    const isNewBest = run.time > prev;
    u.plays += 1;
    u.totalTime = Math.round((u.totalTime + run.time) * 10) / 10;
    u.bestCoins = Math.max(u.bestCoins, coins);
    u.lastAt = run.at;
    if (isNewBest) u.best = run;
    u.history.unshift(run);
    u.history.length = Math.min(u.history.length, HISTORY_MAX);
    write(USERS_KEY, all);

    const list = await ranking('time');
    return {
      guest: false, isNewBest, prevBest: prev,
      rank: list.findIndex((x) => keyOf(x.id) === key) + 1,
      total: list.length,
    };
  }

  return { signup, login, logout, current, setGender, ranking, bestTime, recordRun, ID_RE };
})();
