/* =========================================================
 * sound.js — 효과음 + 배경음악 (WebAudio로 직접 합성, 파일 필요 없음)
 *   Sound.init()      첫 키 입력/터치 때 호출 (브라우저 자동재생 정책)
 *   Sound.play(name)  jump, slide, coin, hit, power, shield, caught, beep, go, stage, whoosh
 *   Sound.music(on)   배경음악 켜기/끄기
 *   Sound.toggleMute()
 * ========================================================= */
const Sound = (() => {
  const MUTE_KEY = 'surviveSchool.muted';
  let ac = null, master = null, musicGain = null;
  let muted = false;
  try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch (e) { /* 무시 */ }
  let musicOn = false, nextNoteTime = 0, step = 0, timer = null;

  const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    master = ac.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ac.destination);
    musicGain = ac.createGain();
    musicGain.gain.value = 0.32;
    musicGain.connect(master);
  }

  function tone(freq, dur, { type = 'square', vol = 0.2, to = null, when = 0, dest = null } = {}) {
    if (!ac) return;
    const t0 = ac.currentTime + when;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g); g.connect(dest || master);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }

  let noiseBuf = null;
  function noise(dur, { vol = 0.3, freq = 1200, when = 0, dest = null } = {}) {
    if (!ac) return;
    if (!noiseBuf) {
      noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const t0 = ac.currentTime + when;
    const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    src.buffer = noiseBuf;
    f.type = 'bandpass'; f.frequency.value = freq;
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(dest || master);
    src.start(t0); src.stop(t0 + dur + 0.02);
  }

  const SFX = {
    jump:   () => tone(330, 0.18, { to: 760, vol: 0.14 }),
    slide:  () => noise(0.25, { vol: 0.25, freq: 900 }),
    coin:   () => { tone(988, 0.07, { vol: 0.1 }); tone(1319, 0.16, { vol: 0.1, when: 0.06 }); },
    hit:    () => { noise(0.3, { vol: 0.5, freq: 300 }); tone(160, 0.3, { type: 'sawtooth', to: 50, vol: 0.2 }); },
    smash:  () => { noise(0.35, { vol: 0.45, freq: 700 }); tone(500, 0.2, { type: 'square', to: 120, vol: 0.12 }); },
    power:  () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.14, { vol: 0.12, when: i * 0.07 })),
    shield: () => { tone(440, 0.3, { type: 'triangle', to: 880, vol: 0.2 }); },
    caught: () => { tone(392, 0.25, { type: 'sawtooth', vol: 0.18 }); tone(311, 0.25, { type: 'sawtooth', vol: 0.18, when: 0.25 }); tone(233, 0.7, { type: 'sawtooth', to: 110, vol: 0.18, when: 0.5 }); },
    beep:   () => tone(660, 0.15, { vol: 0.15 }),
    go:     () => tone(1320, 0.4, { vol: 0.15 }),
    stage:  () => [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.12, { type: 'triangle', vol: 0.18, when: i * 0.08 })),
    whoosh: () => noise(0.4, { vol: 0.2, freq: 2500 }),
  };

  function play(name) {
    if (!ac || muted || !SFX[name]) return;
    SFX[name]();
  }

  /* ---------- 배경음악: 긴박한 추격 테마 (A 단조) ---------- */
  const BPM = 160, STEP = 60 / BPM / 2;
  const ROOTS = [45, 43, 41, 40];
  const MELODY = [
    69, 0, 72, 0, 76, 74, 72, 71, 67, 0, 71, 0, 74, 72, 71, 67,
    65, 0, 69, 0, 72, 71, 69, 67, 68, 0, 71, 0, 76, 0, 74, 0,
  ];
  function scheduleStep(s, time) {
    const when = time - ac.currentTime;
    const root = ROOTS[Math.floor(s / 8) % 4];
    const pat = [0, 0, 12, 0, 0, 12, 0, 12][s % 8];
    tone(midi(root + pat), STEP * 0.9, { type: 'triangle', vol: 0.35, when, dest: musicGain });
    const m = MELODY[s % 32];
    if (m) tone(midi(m), STEP * 1.6, { type: 'square', vol: 0.07, when, dest: musicGain });
    if (s % 4 === 0) tone(120, 0.12, { type: 'sine', to: 40, vol: 0.5, when, dest: musicGain });
    noise(0.04, { vol: s % 2 ? 0.05 : 0.09, freq: 7000, when, dest: musicGain });
  }
  function scheduler() {
    while (nextNoteTime < ac.currentTime + 0.12) {
      scheduleStep(step, nextNoteTime);
      nextNoteTime += STEP;
      step = (step + 1) % 32;
    }
  }
  function music(on) {
    if (!ac) return;
    if (on && !musicOn) {
      musicOn = true;
      step = 0;
      nextNoteTime = ac.currentTime + 0.05;
      timer = setInterval(scheduler, 30);
    } else if (!on && musicOn) {
      musicOn = false;
      clearInterval(timer);
    }
  }

  function toggleMute() {
    muted = !muted;
    try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch (e) { /* 무시 */ }
    if (master) master.gain.value = muted ? 0 : 0.5;
    return muted;
  }

  return { init, play, music, toggleMute, isMuted: () => muted };
})();
