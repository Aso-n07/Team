/* =========================================================
 * login.js — 로그인 / 회원가입 페이지
 *   login.html?next=game  처럼 next를 주면 로그인 후 그 페이지로 이동
 * ========================================================= */
{
  const $ = (id) => document.getElementById(id);
  const NEXT_PAGES = { game: 'game.html', ranking: 'ranking.html', main: 'index.html' };
  const next = NEXT_PAGES[new URLSearchParams(location.search).get('next')] || 'index.html';

  let mode = 'login';
  let gender = loadPlayer().gender;

  /* 배경: 천천히 흐르는 복도 */
  const bg = $('bg-canvas');
  const bgCtx = bg.getContext('2d');
  function resizeBg() {
    const dpr = window.devicePixelRatio || 1;
    bg.width = innerWidth * dpr;
    bg.height = innerHeight * dpr;
    bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  addEventListener('resize', resizeBg);
  resizeBg();

  /* 증명사진: 선택한 캐릭터 */
  const photo = $('photo');
  const pctx = photo.getContext('2d');
  function drawPhoto(t) {
    pctx.clearRect(0, 0, photo.width, photo.height);
    drawCharacter(pctx, gender, photo.width / 2, photo.height - 14, { scale: photo.height / 78, t, running: false });
  }

  function frame(now) {
    drawHallway(bgCtx, innerWidth, innerHeight, now / 1000 * 40);
    bgCtx.fillStyle = 'rgba(43,33,24,0.35)';
    bgCtx.fillRect(0, 0, innerWidth, innerHeight);
    drawPhoto(now / 1000);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  /* 로그인 상태 화면 */
  function showLogged(user) {
    $('auth-box').hidden = true;
    $('logged-box').hidden = false;
    $('logged-name').textContent = user.id;
    gender = user.gender;
  }

  /* 탭 전환 */
  function setMode(m) {
    mode = m;
    $('tab-login').setAttribute('aria-selected', String(m === 'login'));
    $('tab-signup').setAttribute('aria-selected', String(m === 'signup'));
    document.querySelector('.signup-only').hidden = m !== 'signup';
    $('btn-submit').textContent = m === 'login' ? '등교하기' : '학생증 발급받기';
    $('in-pw').autocomplete = m === 'login' ? 'current-password' : 'new-password';
    $('photo-label').textContent = m === 'login' ? '증명사진' : '내 캐릭터';
    $('form-error').textContent = '';
    $('in-id').focus();
  }
  $('tab-login').addEventListener('click', () => setMode('login'));
  $('tab-signup').addEventListener('click', () => setMode('signup'));

  document.querySelectorAll('.gender-pick button').forEach((b) => {
    b.addEventListener('click', () => {
      gender = b.dataset.gender;
      document.querySelectorAll('.gender-pick button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    });
  });
  document.querySelectorAll('.gender-pick button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.gender === gender)));

  /* 제출 */
  $('auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = $('in-id').value.trim();
    const pw = $('in-pw').value;
    const err = $('form-error');
    err.textContent = '';
    try {
      let user;
      if (mode === 'signup') {
        if (pw !== $('in-pw2').value) throw new Error('비밀번호 확인이 일치하지 않아요.');
        user = await Store.signup(id, pw, gender);
      } else {
        if (!id || !pw) throw new Error('아이디와 비밀번호를 입력해 주세요.');
        user = await Store.login(id, pw);
      }
      savePlayer({ name: user.id, gender: user.gender });
      location.href = next;
    } catch (ex) {
      err.textContent = ex.message;
    }
  });

  $('btn-logout').addEventListener('click', async () => {
    await Store.logout();
    savePlayer({ name: '', gender: loadPlayer().gender });
    $('auth-box').hidden = false;
    $('logged-box').hidden = true;
    setMode('login');
  });

  Store.current().then((me) => {
    if (me) showLogged(me);
    else if (new URLSearchParams(location.search).get('mode') === 'signup') setMode('signup');
  });
}
