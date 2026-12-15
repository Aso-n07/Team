/* =========================================================
 * ranking.js — 유저별 랭킹 페이지
 *   Store.ranking() 결과로 시상대(1~3위) + 전체 목록 + 내 기록을 그림
 * ========================================================= */
{
  const $ = (id) => document.getElementById(id);
  let by = 'time';
  let me = null;
  let list = [];
  const animated = [];   // 시상대 캐릭터는 달리는 애니메이션

  function formatTime(sec) {
    const s = Math.max(0, Number(sec) || 0);
    const m = Math.floor(s / 60);
    return `${String(m).padStart(2, '0')}:${(s % 60).toFixed(1).padStart(4, '0')}`;
  }
  function formatDate(ms) {
    if (!ms) return '-';
    const d = new Date(ms);
    return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  const valueOf = (u) => (by === 'coins' ? `A+ ${u.bestCoins}개` : formatTime(u.best.time));
  const subOf = (u) => (by === 'coins'
    ? `버틴 시간 ${formatTime(u.best.time)}`
    : `A+ ${u.best.coins}개 · ${u.best.stage + 1}교시`);

  function avatar(gender, w, h, running = false) {
    const c = document.createElement('canvas');
    c.width = w * 2;
    c.height = h * 2;
    c.setAttribute('aria-hidden', 'true');
    const draw = (t) => {
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, c.width, c.height);
      drawCharacter(ctx, gender, c.width / 2, c.height - 6, { scale: c.height / 82, t, running });
    };
    draw(0);
    if (running) animated.push(draw);
    return c;
  }

  function isMe(u) { return me && u.id.toLowerCase() === me.id.toLowerCase(); }

  function renderPodium() {
    const podium = $('podium');
    podium.textContent = '';
    animated.length = 0;
    // 화면 순서: 2위 - 1위 - 3위
    [1, 0, 2].forEach((i) => {
      const u = list[i];
      const spot = document.createElement('div');
      spot.className = `podium-spot p${i + 1}${u ? '' : ' empty'}`;
      if (u) {
        spot.appendChild(avatar(u.gender, 92, 104, true));
        const name = document.createElement('span');
        name.className = 'podium-name';
        name.textContent = u.id;
        if (isMe(u)) {
          const tag = document.createElement('span');
          tag.className = 'tag-me';
          tag.textContent = '나';
          name.appendChild(tag);
        }
        const val = document.createElement('span');
        val.className = 'podium-value';
        val.textContent = valueOf(u);
        spot.append(name, val);
      } else {
        const name = document.createElement('span');
        name.className = 'podium-name';
        name.textContent = '비어 있음';
        spot.appendChild(name);
      }
      const block = document.createElement('div');
      block.className = 'podium-block';
      block.textContent = ['🥇', '🥈', '🥉'][i];
      spot.appendChild(block);
      podium.appendChild(spot);
    });
  }

  function renderList() {
    const ol = $('rank-list');
    ol.textContent = '';
    list.forEach((u, i) => {
      const li = document.createElement('li');
      li.className = `rank-row${isMe(u) ? ' me' : ''}`;
      const no = document.createElement('span');
      no.className = 'rank-no';
      no.textContent = String(i + 1);
      const who = document.createElement('div');
      who.className = 'rank-who';
      const name = document.createElement('strong');
      name.textContent = u.id;
      if (isMe(u)) {
        const tag = document.createElement('span');
        tag.className = 'tag-me';
        tag.textContent = '나';
        name.appendChild(tag);
      }
      const small = document.createElement('small');
      small.textContent = `${u.plays}판 플레이 · 최근 ${formatDate(u.lastAt)}`;
      who.append(name, small);
      const val = document.createElement('div');
      val.className = 'rank-value';
      const strong = document.createElement('strong');
      strong.textContent = valueOf(u);
      const sub = document.createElement('small');
      sub.textContent = subOf(u);
      val.append(strong, sub);
      li.append(no, avatar(u.gender, 40, 44), who, val);
      ol.appendChild(li);
    });
    $('empty').hidden = list.length > 0;
    $('podium').hidden = list.length === 0;
  }

  function renderMe() {
    const body = $('me-body');
    body.textContent = '';
    if (!me) {
      body.innerHTML = `
        <p class="note">로그인하면 내 기록이 랭킹에 올라가요.</p>
        <a class="btn btn-primary" href="login.html?next=ranking">로그인</a>
        <a class="btn" href="login.html?next=ranking&mode=signup">회원가입</a>`;
      return;
    }
    const rankIdx = list.findIndex(isMe);
    const head = document.createElement('div');
    head.className = 'me-head';
    const info = document.createElement('div');
    const name = document.createElement('strong');
    name.textContent = me.id;
    const rank = document.createElement('span');
    rank.textContent = rankIdx >= 0 ? `전체 ${list.length}명 중 ${rankIdx + 1}위` : '아직 기록이 없어요';
    info.append(name, rank);
    head.append(avatar(me.gender, 64, 74), info);

    const stats = document.createElement('div');
    stats.className = 'me-stats';
    [
      ['최고 버틴 시간', me.best ? formatTime(me.best.time) : '-'],
      ['최고 A+', `${me.bestCoins}개`],
      ['플레이 횟수', `${me.plays}판`],
      ['총 도망친 시간', formatTime(me.totalTime)],
    ].forEach(([label, value]) => {
      const d = document.createElement('div');
      const l = document.createElement('span');
      l.textContent = label;
      const v = document.createElement('strong');
      v.textContent = value;
      d.append(l, v);
      stats.appendChild(d);
    });
    body.append(head, stats);

    if (me.history.length) {
      const recent = document.createElement('div');
      recent.className = 'recent';
      const h3 = document.createElement('h3');
      h3.textContent = '최근 기록';
      const ol = document.createElement('ol');
      me.history.slice(0, 5).forEach((r) => {
        const li = document.createElement('li');
        const left = document.createElement('span');
        left.textContent = `${formatTime(r.time)} · A+ ${r.coins}`;
        const time = document.createElement('time');
        time.textContent = formatDate(r.at);
        li.append(left, time);
        ol.appendChild(li);
      });
      recent.append(h3, ol);
      body.appendChild(recent);
    }

    const play = document.createElement('a');
    play.className = 'btn btn-primary';
    play.href = 'game.html';
    play.textContent = '▶ 기록 갱신하러 가기';
    const logout = document.createElement('button');
    logout.className = 'btn';
    logout.type = 'button';
    logout.textContent = '로그아웃';
    logout.addEventListener('click', async () => {
      await Store.logout();
      savePlayer({ name: '', gender: loadPlayer().gender });
      me = null;
      render();
    });
    body.append(play, logout);
  }

  async function load() {
    try {
      [me, list] = await Promise.all([Store.current(), Store.ranking(by)]);
    } catch (e) {
      me = null;
      list = [];
      $('empty').hidden = false;
      $('empty').firstChild.textContent = `랭킹을 불러오지 못했어요: ${e.message}`;
    }
    render();
  }
  function render() {
    renderPodium();
    renderList();
    renderMe();
  }

  function setTab(next) {
    by = next;
    $('tab-time').setAttribute('aria-selected', String(by === 'time'));
    $('tab-coins').setAttribute('aria-selected', String(by === 'coins'));
    load();
  }
  $('tab-time').addEventListener('click', () => setTab('time'));
  $('tab-coins').addEventListener('click', () => setTab('coins'));

  function tick(now) {
    for (const draw of animated) draw(now / 1000);
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  load();
}
