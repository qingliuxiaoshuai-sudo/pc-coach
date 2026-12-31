/* ══════════════════════════════════════════════════
   盆底小教练 · PC肌训练助手
   ══════════════════════════════════════════════════ */
const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const todayKey = () => new Date().toISOString().slice(0, 10);
const fmtDate = d => `${d.getMonth() + 1}/${d.getDate()}`;

/* ─────────── 数据存储 ─────────── */
const DEFAULTS = {
  settings: {
    voice: true, sfx: true, music: true, ambient: 'none',
    voiceName: '', rate: 1, cue3: true,
    haptic: true, highlight: true, theme: true, sync: true
  },
  sessions: [], today: {}, levels: {}, badges: [],
  totalReps: 0, totalHold: 0, bestHold: 0, streak: 0, lastDay: null, bestRhythm: 0
};

const Store = {
  d: null,
  load() {
    let fresh = JSON.parse(JSON.stringify(DEFAULTS));
    try {
      const raw = localStorage.getItem('pcCoach.v1');
      if (raw) {
        const saved = JSON.parse(raw);
        fresh = Object.assign(fresh, saved);
        fresh.settings = Object.assign({}, DEFAULTS.settings, saved.settings || {});
      }
    } catch (e) { /* 读取失败用默认值 */ }
    this.d = fresh;
    return this.d;
  },
  save() {
    try { localStorage.setItem('pcCoach.v1', JSON.stringify(this.d)); } catch (e) { /* 隐私模式 */ }
  },
  addSession(s) {
    this.d.sessions.push(s);
    const k = todayKey();
    this.d.today[k] = (this.d.today[k] || 0) + (s.reps || 0);
    this.d.totalReps += s.reps || 0;
    this.d.totalHold += s.hold || 0;
    this.d.bestHold = Math.max(this.d.bestHold, s.bestHold || 0);
    this.d.bestRhythm = Math.max(this.d.bestRhythm, s.score || 0);
    this.checkStreak();
    this.save();
  },
  checkStreak() {
    const k = todayKey();
    if (this.d.lastDay === k) return;
    const y = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
    this.d.streak = this.d.lastDay === y ? this.d.streak + 1 : 1;
    this.d.lastDay = k;
  }
};

/* ─────────── 音效引擎 ─────────── */
const Sfx = {
  ctx: null, master: null, musicGain: null, ambGain: null, ambNodes: [],
  musicTimer: null, musicStep: 0,

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0;
    this.musicGain.connect(this.master);
    this.ambGain = this.ctx.createGain();
    this.ambGain.gain.value = 0;
    this.ambGain.connect(this.master);
  },
  resume() {
    this.init();
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  },
  tone(freq, dur, type, vol, when, dest) {
    if (!this.ctx) return;
    dur = dur || 0.12; type = type || 'sine'; vol = vol == null ? 0.2 : vol; when = when || 0;
    const t0 = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(dest || this.master);
    o.start(t0); o.stop(t0 + dur + 0.02);
  },
  noise(dur, vol, hp) {
    if (!this.ctx) return;
    dur = dur || 0.06; vol = vol == null ? 0.16 : vol; hp = hp || 900;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass'; f.frequency.value = hp;
    const g = this.ctx.createGain(); g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start();
  },
  play(name) {
    if (!Store.d.settings.sfx) return;
    this.resume();
    // 拟声层：与音色层叠加
    {
      if (name === 'squeeze' || name === 'hold' || name === 'relax' ||
          name === 'prepare' || name === 'hit' || name === 'miss') {
        Babble.forPhase(name);
      }
    }
    switch (name) {
      case 'squeeze':
        this.tone(392, 0.10, 'triangle', 0.22);
        this.tone(587, 0.14, 'triangle', 0.16, 0.06);
        break;
      case 'hold':
        this.tone(587, 0.18, 'sine', 0.18);
        break;
      case 'relax':
        this.tone(494, 0.16, 'sine', 0.16);
        this.tone(330, 0.22, 'sine', 0.14, 0.09);
        break;
      case 'tick':
        this.tone(880, 0.06, 'square', 0.07);
        break;
      case 'count':
        this.tone(660, 0.14, 'sine', 0.16);
        break;
      case 'go':
        this.tone(784, 0.10, 'sine', 0.20);
        this.tone(1046, 0.20, 'sine', 0.20, 0.08);
        break;
      case 'hit':
        this.tone(880, 0.09, 'triangle', 0.22);
        this.tone(1318, 0.12, 'triangle', 0.16, 0.04);
        break;
      case 'miss':
        this.tone(180, 0.18, 'sawtooth', 0.10);
        break;
      case 'good':
        [523, 659, 784].forEach((f, i) => this.tone(f, 0.30, 'sine', 0.16, i * 0.08));
        break;
      case 'levelup':
        [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.42, 'triangle', 0.20, i * 0.10));
        break;
      case 'click':
        this.noise(0.04, 0.08, 1600);
        break;
    }
  },
  startMusic() {
    this.resume();
    if (this.musicTimer) return;
    // 轻快的循环：C 大调五声，鼓点 + 贝斯 + 琶音
    const scale = [523.25, 587.33, 659.25, 783.99, 880.00];
    const bass  = [130.81, 146.83, 174.61, 196.00];
    this.musicStep = 0;
    const beat = 0.26;              // 每拍 260ms ≈ 115 BPM
    const tick = () => {
      if (!this.ctx) return;
      const s = this.musicStep;
      // 底鼓（每 2 拍）
      if (s % 2 === 0) this.kick(0, this.musicGain);
      // 沙锤（反拍）
      if (s % 2 === 1) this.hat(0, this.musicGain, 0.035);
      // 贝斯
      this.tone(bass[Math.floor(s / 2) % bass.length], beat * 0.9, 'triangle', 0.085, 0, this.musicGain);
      // 琶音
      this.tone(scale[s % scale.length], beat * 0.55, 'sine', 0.055, 0, this.musicGain);
      if (s % 4 === 0) this.tone(scale[0] / 2, beat * 1.6, 'sine', 0.05, 0, this.musicGain);
      this.musicStep++;
    };
    if (this.ctx) this.musicGain.gain.setTargetAtTime(Store.d.settings.music ? 0.55 : 0, this.ctx.currentTime, 0.4);
    tick();
    this.musicTimer = setInterval(tick, beat * 1000);
  },

  /* 底鼓：低频正弦下滑 */
  kick(when, dest) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, t0);
    o.frequency.exponentialRampToValueAtTime(45, t0 + 0.12);
    g.gain.setValueAtTime(0.30, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.20);
    o.connect(g); g.connect(dest || this.master);
    o.start(t0); o.stop(t0 + 0.22);
  },

  /* 沙锤：短噪声 */
  hat(when, dest, vol) {
    if (!this.ctx) return;
    const dur = 0.045;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass'; f.frequency.value = 6500;
    const g = this.ctx.createGain();
    g.gain.value = vol == null ? 0.05 : vol;
    src.connect(f); f.connect(g); g.connect(dest || this.master);
    src.start(this.ctx.currentTime + when);
  },
  stopMusic() {
    if (this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = null; }
    if (this.musicGain && this.ctx) this.musicGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.25);
  },
  setMusic(on) {
    if (!this.ctx) return;
    this.musicGain.gain.setTargetAtTime(on ? 0.5 : 0, this.ctx.currentTime, 0.3);
  },
  setAmbient(kind) {
    this.resume();
    this.ambNodes.forEach(n => { try { n.stop(); } catch (e) { try { n.disconnect(); } catch (e2) {} } });
    this.ambNodes = [];
    if (!this.ctx) return;
    if (!kind || kind === 'none') { this.ambGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4); return; }
    const len = this.ctx.sampleRate * 3;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    const f = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    g.gain.value = 0;
    if (kind === 'rain') { f.type = 'highpass'; f.frequency.value = 1400; g.gain.value = 0.16; }
    else if (kind === 'ocean') { f.type = 'lowpass'; f.frequency.value = 420; g.gain.value = 0.30; }
    else { f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 0.6; g.gain.value = 0.18; }
    src.connect(f); f.connect(g); g.connect(this.ambGain);
    src.start();
    this.ambNodes = [src, f, g];
    this.ambGain.gain.setTargetAtTime(0.9, this.ctx.currentTime, 0.8);
  }
};

/* ─────────── 语音教练 ─────────── */
const Voice = {
  voices: [],
  init() {
    if (!('speechSynthesis' in window)) return;
    const load = () => {
      this.voices = speechSynthesis.getVoices() || [];
      this.fillSelect();
    };
    load();
    speechSynthesis.onvoiceschanged = load;
  },
  pick() {
    const list = this.voices.length ? this.voices : (window.speechSynthesis ? speechSynthesis.getVoices() : []);
    const want = Store.d.settings.voiceName;
    if (want) { const v = list.find(x => x.name === want); if (v) return v; }
    const zh = list.filter(v => /zh|cmn|Chinese/i.test((v.lang || '') + v.name));
    return zh[0] || list.find(v => /^zh/i.test(v.lang || '')) || null;
  },
  fillSelect() {
    const sel = $('#setVoiceName');
    if (!sel) return;
    const list = this.voices.length ? this.voices : (window.speechSynthesis ? speechSynthesis.getVoices() : []);
    const zh = list.filter(v => /zh|cmn/i.test(v.lang || ''));
    const use = zh.length ? zh : list;
    sel.innerHTML = '<option value="">自动（中文优先）</option>' +
      use.map(v => `<option value="${String(v.name).replace(/"/g, '&quot;')}">${v.name} · ${v.lang}</option>`).join('');
    sel.value = Store.d.settings.voiceName || '';
  },
  say(text, opts) {
    if (!Store.d.settings.voice || !('speechSynthesis' in window)) return;
    opts = opts || {};
    try {
      if (opts.interrupt !== false) speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      const v = this.pick();
      if (v) u.voice = v;
      u.lang = (v && v.lang) || 'zh-CN';
      u.rate = (Store.d.settings.rate || 1) * (opts.rate || 1);
      u.pitch = opts.pitch || 1.05;
      u.volume = opts.volume == null ? 1 : opts.volume;
      speechSynthesis.speak(u);
    } catch (e) { /* 忽略 */ }
  },
  stop() { try { speechSynthesis.cancel(); } catch (e) {} }
};

/* ─────────── 萌系教练角色（纯 SVG） ─────────── */
// 教练角色定义见 coach.js（window.COACH_SVG）


/* ─────────── 课程关卡 ─────────── */
const LEVELS = [
  { id: 1, name: '初次见面',  mode: 'guided', squeeze: 4,  relax: 7,  reps: 5,  desc: '4 秒收紧 · 7 秒放松 × 5 次' },
  { id: 2, name: '耐力起步',  mode: 'guided', squeeze: 7,  relax: 9,  reps: 6,  desc: '7 秒收紧 · 9 秒放松 × 6 次' },
  { id: 3, name: '稳扎稳打',  mode: 'guided', squeeze: 10, relax: 10, reps: 8,  desc: '10 秒收紧 · 10 秒放松 × 8 次' },
  { id: 4, name: '快速收缩',  mode: 'guided', squeeze: 3,  relax: 5,  reps: 12, desc: '3 秒收紧 · 5 秒放松 × 12 次' },
  { id: 5, name: '长时坚持',  mode: 'guided', squeeze: 15, relax: 15, reps: 10, desc: '15 秒收紧 · 15 秒放松 × 10 次' },
  { id: 6, name: '节拍大师',  mode: 'rhythm', duration: 60, speed: 1.0, desc: '60 秒节奏挑战，音符落点准确' }
];

const BADGES = [
  { id: 'first',   icon: '🌱', name: '初次启程',   desc: '完成第一次训练' },
  { id: 'streak3', icon: '🔥', name: '三日不断',   desc: '连续 3 天训练' },
  { id: 'streak7', icon: '🏆', name: '七日坚持',   desc: '连续 7 天训练' },
  { id: 'rep100',  icon: '💪', name: '百次收缩',   desc: '累计完成 100 次收缩' },
  { id: 'hold30',  icon: '⏱', name: '铁人hold',   desc: '单次保持超过 30 秒' },
  { id: 'rhythm',  icon: '🎯', name: '节奏达人',   desc: '节奏挑战得分超过 1200' },
  { id: 'all3',    icon: '👑', name: '全线通关',   desc: '所有关卡拿到 3 星' },
  { id: 'total50', icon: '🌈', name: '五十次正念', desc: '累计完成 50 次收缩' }
];

/* ─────────── Toast ─────────── */
let toastTimer = null;
function toast(msg) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2100);
}

/* ─────────── 导航 ─────────── */
function showScreen(id) {
  $$('.screen').forEach(s => s.classList.remove('active'));
  const el = $('#' + id);
  if (el) el.classList.add('active');
  const nav = id.replace('screen-', '');
  $$('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.nav === nav));
  document.body.classList.toggle('in-train', id === 'screen-train' || id === 'screen-done');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function navTo(name) {
  if (name === 'train' || name === 'done') return;
  stopAllAudio();
  showScreen('screen-' + name);
  if (name === 'stats') renderStats();
  if (name === 'levels') renderLevels('#levelListBig');
  if (name === 'home') renderHome();
}

/* ═══════════ 引导 / 自由 / 呼吸训练 ═══════════ */
const Trainer = {
  running: false, cfg: null, rep: 0, phase: 'idle', phaseLeft: 0, phaseTotal: 0,
  timer: null, raf: null, tickAt: 0, lastCountSec: null,
  holdStart: 0, holdAccum: 0, reps: 0, xp: 0,
  userHolding: false, onDone: null,
  bIdx: 0, bCount: 0, bTimer: null,

  start(cfg) {
    this.stop();
    this.cfg = Object.assign({ mode: 'guided', squeeze: 8, relax: 10, reps: 10 }, cfg);
    this.rep = 0; this.phase = 'idle'; this.reps = 0; this.xp = 0;
    this.holdAccum = 0; this.holdStart = 0; this.userHolding = false;
    this.running = true;

    const names = { guided: '引导训练', free: '自由练习', breathe: '呼吸冥想' };
    $('#trainModeName').textContent = names[this.cfg.mode] || '引导训练';
    $('#trainSubName').textContent = this.cfg.levelName || '';
    $('#trainXp').textContent = '0';
    $('#msRep').textContent = '0';
    $('#msHold').textContent = '0.0s';
    $('#msAcc').textContent = '—';
    $('#trainPBar').style.width = '0%';

    const oldOrb = $('#breathOrb');
    if (oldOrb) oldOrb.remove();
    $('#coachHost').innerHTML = COACH_SVG;

    const pad = $('#btnPad'), label = $('#padLabel'), tip = $('#padTip');
    if (this.cfg.mode === 'guided') {
      pad.style.display = '';
      label.textContent = '跟着口令来';
      tip.textContent = '按住不放即视为收紧，松手即放松；也可以只听口令';
    } else if (this.cfg.mode === 'free') {
      pad.style.display = '';
      label.textContent = '按住 · 收紧';
      tip.textContent = '按住不放即视为收紧，松手即放松';
    } else {
      pad.style.display = 'none';
    }

    this.tickAt = performance.now();
    this.loop();
    if (this.cfg.mode === 'breathe') this.startBreathe();
    else this.nextPhase(true);
  },

  stop() {
    this.running = false;
    clearTimeout(this.timer);
    clearTimeout(this.bTimer);
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = null;
    Voice.stop();
    document.body.dataset.phase = '';
    const svg = $('.coach');
    if (svg) svg.classList.remove('squeezing', 'holding', 'relaxing');
  },

  loop() {
    if (!this.running) return;
    const now = performance.now();
    const dt = (now - this.tickAt) / 1000;
    this.tickAt = now;
    if (this.phase !== 'idle' && this.phase !== 'done') {
      this.phaseLeft -= dt;
      if (this.phaseLeft <= 0) this.advance();
      else this.renderPhase();
    }
    this.raf = requestAnimationFrame(() => this.loop());
  },

  nextPhase(first) {
    if (!this.running) return;
    const c = this.cfg;

    if (c.mode === 'free') {
      if (first) {
        this.phase = 'idle';
        this.phaseTotal = 0; this.phaseLeft = 0;
        this.showFreeIdle();
        this.setCoachState('relaxing');
        Voice.say('自由练习模式，按住下方按钮收紧，松开放松。建议收紧八秒，放松十秒。');
      }
      return;
    }

    const holdDur = Math.max(2, Math.round(c.squeeze * 0.5));

    switch (this.phase) {
      case 'idle':
        this.setPhase('prepare', 3, '准备', '跟教练一起准备');
        Voice.say('准备');
        Sfx.play('count');
        break;

      case 'prepare':
        this.setPhase('squeeze', c.squeeze, '收紧', '收紧盆底肌，像憋住尿一样');
        Sfx.play('squeeze');
        Voice.say('收紧');
        this.holdStart = performance.now();
        break;

      case 'squeeze':
        this.setPhase('hold', holdDur, '保持', '保持住，别憋气');
        Sfx.play('hold');
        Voice.say('保持');
        break;

      case 'hold':
        this.setPhase('relax', c.relax, '放松', '完全放松，让肌肉恢复');
        Sfx.play('relax');
        Voice.say('放松');
        if (this.holdStart) {
          this.holdAccum += (performance.now() - this.holdStart) / 1000;
          this.holdStart = 0;
        }
        this.rep++;
        this.reps = this.rep;
        $('#msRep').textContent = String(this.reps);
        $('#msHold').textContent = this.holdAccum.toFixed(1) + 's';
        this.addXp(10 + Math.round(c.squeeze * 0.5));
        $('#trainPBar').style.width = (clamp(this.rep / c.reps, 0, 1) * 100).toFixed(1) + '%';
        break;

      case 'relax':
        if (this.rep >= c.reps) { this.finish(); return; }
        this.setPhase('squeeze', c.squeeze, '收紧', '收紧盆底肌，像憋住尿一样');
        Sfx.play('squeeze');
        Voice.say('收紧');
        this.holdStart = performance.now();
        break;
    }
  },

  showFreeIdle() {
    $('#phaseLabel').textContent = '自由';
    $('#phaseSec').textContent = '∞';
    $('#phaseUnit').textContent = '按住继续';
    $('#cueText').textContent = '建议收紧 8 秒，放松 10 秒';
    $('#ringFg').style.strokeDashoffset = '0';
    document.body.dataset.phase = 'relax';
  },

  setPhase(phase, dur, label, cue) {
    this.phase = phase;
    this.phaseTotal = dur;
    this.phaseLeft = dur;
    this.lastCountSec = null;
    $('#phaseLabel').textContent = label;
    $('#phaseUnit').textContent = '秒';
    $('#cueText').textContent = cue;
    document.body.dataset.phase = phase === 'prepare' ? 'relax' : phase;
    this.setCoachState(phase === 'squeeze' ? 'squeezing' : phase === 'hold' ? 'holding' : 'relaxing');
    if (Store.d.settings.sfx) Babble.forPhase(phase);
    $('#coachState').textContent = { prepare: '准备', squeeze: '收紧中', hold: '保持中', relax: '放松中' }[phase] || '';
    this.renderPhase();
  },

  renderPhase() {
    const total = this.phaseTotal || 1;
    const left = Math.max(0, this.phaseLeft);
    const circ = 552.9;
    $('#ringFg').style.strokeDashoffset = String(circ * (1 - clamp(left / total, 0, 1)));
    $('#phaseSec').textContent = left.toFixed(1);
    const sec = Math.ceil(left);
    if (sec !== this.lastCountSec) {
      this.lastCountSec = sec;
      if (sec >= 1 && sec <= 3 && Store.d.settings.cue3) {
        Sfx.play('tick');
        if (this.phase === 'hold') Voice.say(['三', '二', '一'][sec - 1], { rate: 1.15, volume: 0.8 });
      }
    }
  },

  advance() {
    if (!this.running) return;
    if (this.cfg.mode === 'free') {
      this.phase = 'idle';
      this.phaseTotal = 0;
      this.phaseLeft = 0;
      this.showFreeIdle();
      this.setCoachState('relaxing');
      return;
    }
    this.nextPhase(false);
  },

  addXp(n) {
    this.xp += n;
    $('#trainXp').textContent = String(this.xp);
  },

  pressDown() {
    if (!this.running || this.cfg.mode === 'breathe') return;
    this.userHolding = true;
    const pad = $('#btnPad');
    if (pad) pad.classList.add('down');
    if (Store.d.settings.haptic && navigator.vibrate) navigator.vibrate(18);
    if (this.cfg.mode === 'free') {
      if (this.phase !== 'hold') {
        this.holdStart = performance.now();
        this.setPhase('hold', 3600, '保持', '收紧中，保持住');
        this.setCoachState('holding');
        Sfx.play('squeeze');
      }
    } else if (this.phase === 'squeeze' || this.phase === 'hold') {
      this.setCoachState('holding');
    }
  },

  pressUp() {
    if (!this.running) return;
    this.userHolding = false;
    const pad = $('#btnPad');
    if (pad) pad.classList.remove('down');
    if (this.cfg.mode === 'free' && this.phase === 'hold') {
      const dur = this.holdStart ? (performance.now() - this.holdStart) / 1000 : 0;
      this.holdAccum += dur;
      this.holdStart = 0;
      this.reps++;
      this.rep = this.reps;
      $('#msRep').textContent = String(this.reps);
      $('#msHold').textContent = this.holdAccum.toFixed(1) + 's';
      this.addXp(Math.round(dur * 4) + 10);
      this.phase = 'idle';
      this.phaseTotal = 0;
      this.phaseLeft = 0;
      this.showFreeIdle();
      this.setCoachState('relaxing');
      Sfx.play('relax');
      Voice.say('放松');
      if (Store.d.settings.haptic && navigator.vibrate) navigator.vibrate([10, 40, 10]);
    }
  },

  setCoachState(s) {
    const coach = $('.coach');
    if (!coach) return;
    coach.classList.remove('idle', 'squeezing', 'holding', 'relaxing');
    coach.classList.add(s || 'idle');
  },

  /* 呼吸模式：4-4-4-4 箱式呼吸 */
  breatheSteps: [
    { label: '吸气', dur: 4, cls: 'in',  say: '吸气' },
    { label: '屏息', dur: 4, cls: '',    say: '保持' },
    { label: '呼气', dur: 4, cls: 'out', say: '呼气' },
    { label: '静止', dur: 4, cls: '',    say: '放松' }
  ],
  startBreathe() {
    this.bIdx = 0; this.bCount = 0;
    const c = $('.stage-center');
    if (!$('#breathOrb')) {
      const d = document.createElement('div');
      d.id = 'breathOrb'; d.className = 'breath-orb';
      c.insertBefore(d, c.firstChild);
    }
    const tick = () => {
      if (!this.running) return;
      const st = this.breatheSteps[this.bIdx];
      $('#phaseLabel').textContent = st.label;
      $('#phaseSec').textContent = String(st.dur);
      $('#phaseUnit').textContent = '秒';
      $('#cueText').textContent = '跟随节拍呼吸，放松盆底与全身';
      document.body.dataset.phase = 'relax';
      const orb = $('#breathOrb');
      if (orb) orb.className = 'breath-orb ' + st.cls;
      this.setCoachState(st.cls === 'in' ? 'holding' : 'relaxing');
      Voice.say(st.say, { rate: 0.9 });
      Sfx.play('tick');
      this.bIdx = (this.bIdx + 1) % this.breatheSteps.length;
      this.bCount++;
      $('#trainPBar').style.width = (this.bCount / (this.cfg.breatheRounds || 6) * 100).toFixed(1) + '%';
      if (this.bCount >= (this.cfg.breatheRounds || 6)) { this.finish(); return; }
      this.bTimer = setTimeout(tick, st.dur * 1000);
    };
    tick();
  },

  finish() {
    if (!this.running) return;
    this.running = false;
    clearTimeout(this.timer);
    clearTimeout(this.bTimer);
    if (this.raf) cancelAnimationFrame(this.raf);
    Voice.stop();
    Sfx.play('good');
    const result = {
      mode: this.cfg.mode,
      reps: this.reps,
      hold: this.holdAccum,
      bestHold: this.holdAccum,
      xp: this.xp,
      levelId: this.cfg.levelId || null
    };
    if (this.onDone) this.onDone(result);
  }
};

/* ═══════════ 节奏挑战 ═══════════ */
const Rhythm = {
  running: false, notes: [], score: 0, combo: 0, maxCombo: 0,
  hits: 0, judged: 0, startAt: 0, duration: 60, raf: null,
  keyQueue: ['d', 'f'], spawnTimer: null, speed: 1, hitWindow: 0.24, bpm: 96,
  onDone: null,

  start(cfg) {
    this.stop();
    this.score = 0; this.combo = 0; this.maxCombo = 0;
    this.hits = 0; this.judged = 0;
    this.duration = (cfg && cfg.duration) || 60;
    this.speed = (cfg && cfg.speed) || 1;
    this.keyQueue = ['d', 'f'];
    this.running = true;
    this.notes = [];
    this.startAt = performance.now();
    Metronome.start(this.bpm || 96);
    this.spawn();
    this.loop();
  },

  stop() {
    this.running = false;
    clearTimeout(this.spawnTimer);
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = null;
    Metronome.stop();
  },

  spawn() {
    if (!this.running) return;
    // 跟随节拍器的半拍/整拍，落点更贴合音乐
    const beat = 60 / (this.bpm || 96);
    const gap = (beat * (Math.random() < 0.5 ? 1 : 2)) / this.speed;
    this.notes.push({
      t: performance.now() / 1000 + gap,
      key: this.keyQueue[Math.floor(Math.random() * this.keyQueue.length)],
      hit: false, judged: false, x: 0, y: 0
    });
    this.spawnTimer = setTimeout(() => this.spawn(), gap * 1000);
  },

  loop() {
    if (!this.running) return;
    const now = performance.now() / 1000;
    const canvas = $('#rhythmCanvas');
    const ctx = canvas.getContext('2d');
    this.draw(ctx, canvas, now);

    for (const n of this.notes) {
      if (n.judged) continue;
      const dt = now - n.t;
      if (dt > this.hitWindow) {
        n.judged = true; this.judged++; this.combo = 0;
        this.updateHud();
        Sfx.play('miss');
      } else if (dt < -1.6) {
        n.judged = true;
      }
    }
    this.notes = this.notes.filter(n => now - n.t < 1.0);

    const elapsed = now - this.startAt / 1000;
    $('#trainPBar').style.width = (clamp(elapsed / this.duration, 0, 1) * 100).toFixed(1) + '%';
    if (elapsed >= this.duration) { this.finish(); return; }
    this.raf = requestAnimationFrame(() => this.loop());
  },

  draw(ctx, canvas, now) {
    const dpr = window.devicePixelRatio || 1;
    const W = canvas.width / dpr, H = canvas.height / dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const hitY = H - 96;
    const laneX = [W * 0.32, W * 0.68];
    const beat = 60 / (this.bpm || 96);
    // 当前拍相位：0~1
    const phase = (now % beat) / beat;
    const pulse = Math.max(0, 1 - phase * 3.5);

    // 背景：竖向淡色条纹
    ctx.fillStyle = 'rgba(91,155,220,.05)';
    ctx.fillRect(0, 0, W, H);

    // 横向网格线：每拍一条
    ctx.strokeStyle = 'rgba(180,150,90,.12)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 10; i++) {
      const y = (H / 10) * i;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }

    // 轨道：连续渐变，底部更明显
    for (let i = 0; i < 2; i++) {
      const col = i === 0 ? '47,111,181' : '255,107,157';
      const grad = ctx.createLinearGradient(0, 0, 0, hitY);
      grad.addColorStop(0, 'rgba(' + col + ',.04)');
      grad.addColorStop(0.6, 'rgba(' + col + ',.13)');
      grad.addColorStop(1, 'rgba(' + col + ',.24)');
      ctx.fillStyle = grad;
      ctx.fillRect(laneX[i] - 27, 0, 54, hitY);
      // 中间分隔线
      ctx.strokeStyle = 'rgba(' + col + ',.22)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(laneX[i], 0); ctx.lineTo(laneX[i], hitY); ctx.stroke();
    }

    // 轨道键位徽章（顶部）
    const badge = (x, key, color) => {
      ctx.save();
      ctx.fillStyle = color;
      ctx.shadowColor = color; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.arc(x, 30, 19, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 16px system-ui';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(key, x, 31);
    };
    badge(laneX[0], 'D', '#3a7fc4');
    badge(laneX[1], 'F', '#ff6b9d');

    // 判定线：随节拍脉动
    ctx.strokeStyle = 'rgba(61,220,151,' + (0.45 + pulse * 0.45) + ')';
    ctx.lineWidth = 3 + pulse * 3;
    ctx.shadowColor = 'rgba(61,220,151,.7)';
    ctx.shadowBlur = 12 + pulse * 16;
    ctx.beginPath(); ctx.moveTo(0, hitY); ctx.lineTo(W, hitY); ctx.stroke();
    ctx.shadowBlur = 0;

    // 判定区圆环
    for (let i = 0; i < 2; i++) {
      const col = i === 0 ? '#3a7fc4' : '#ff6b9d';
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.35 + pulse * 0.4;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(laneX[i], hitY, 27, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // 音符
    const speedPx = 300 / this.speed;
    for (const n of this.notes) {
      const dt = n.t - now;
      const y = hitY - dt * speedPx;
      if (y < -60 || y > H + 60) continue;
      const x = laneX[n.key === 'd' ? 0 : 1];
      n.x = x; n.y = y;
      const near = Math.abs(dt) < this.hitWindow;
      const col = n.key === 'd' ? '#3a7fc4' : '#ff6b9d';
      ctx.save();
      ctx.shadowColor = col; ctx.shadowBlur = near ? 26 : 12;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(x, y, near ? 24 : 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      // 外圈
      ctx.strokeStyle = 'rgba(255,255,255,.55)';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(x, y, near ? 24 : 20, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 17px system-ui';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(n.key.toUpperCase(), x, y + 1);
    }

    // 底部提示
    ctx.font = 'bold 12px system-ui';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(122,104,54,.75)';
    ctx.fillText('音符落到圆环时按对应键', W / 2, H - 26);
  },

  press(key) {
    if (!this.running) return;
    let best = null, bestDiff = 1e9;
    for (const n of this.notes) {
      if (n.judged || n.hit || n.key !== key) continue;
      const diff = Math.abs(n.t - performance.now() / 1000);
      if (diff < bestDiff) { bestDiff = diff; best = n; }
    }
    if (best && bestDiff <= this.hitWindow) {
      best.hit = true; best.judged = true;
      this.hits++; this.judged++;
      const perfect = bestDiff < 0.09;
      const pts = (perfect ? 150 : 100) * (1 + Math.min(this.combo, 20) * 0.05);
      this.score += Math.round(pts);
      this.combo++;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      Sfx.play('hit');
      // 连击越高，音调越高 —— 听觉上的"越连越爽"
      if (this.combo > 0 && this.combo % 5 === 0) {
        Sfx.tone(523.25 * Math.pow(1.0595, Math.min(this.combo, 20)), 0.16, 'triangle', 0.16);
      }
      if (Store.d.settings.haptic && navigator.vibrate) navigator.vibrate(perfect ? 20 : 10);
      this.updateHud();
      if (this.combo > 0 && this.combo % 10 === 0) toast('连击 ' + this.combo + '！');
    } else {
      this.combo = 0;
      this.judged++;
      Sfx.play('miss');
      this.updateHud();
    }
  },

  updateHud() {
    $('#rScore').textContent = String(this.score);
    $('#rCombo').textContent = String(this.combo);
    const acc = this.judged ? Math.round(this.hits / this.judged * 100) : 100;
    $('#rAcc').textContent = acc + '%';
    $('#trainXp').textContent = String(this.score);
  },

  finish() {
    if (!this.running) return;
    this.stop();
    const acc = this.judged ? Math.round(this.hits / this.judged * 100) : 100;
    const result = {
      mode: 'rhythm', reps: this.hits, hold: 0, bestHold: 0,
      score: this.score, combo: this.maxCombo, acc: acc, xp: this.score
    };
    if (this.onDone) this.onDone(result);
  }
};

/* ═══════════ 结算 ═══════════ */
let lastResult = null;

function showDone(r) {
  const stars = r.stars != null ? r.stars : 1;
  const isRhythm = r.mode === 'rhythm';
  $('#doneEmoji').textContent = isRhythm ? (r.acc >= 85 ? '🏆' : '🎯') : (stars >= 3 ? '🎉' : '💪');
  $('#doneTitle').textContent = isRhythm ? '节奏挑战结束' : '训练完成！';
  $('#doneStars').innerHTML = '★★★'.split('').map((c, i) => i < stars ? '<b>' + c + '</b>' : c).join('');
  $('#doneSub').textContent = isRhythm
    ? '准确度 ' + r.acc + '% · 最高连击 ' + r.combo
    : '完成 ' + r.reps + ' 次收缩，累计 ' + r.hold.toFixed(1) + ' 秒';

  const boxes = [];
  boxes.push({ v: r.reps, l: '收缩次数' });
  boxes.push({ v: r.hold.toFixed(1) + 's', l: '累计收缩' });
  if (isRhythm) {
    boxes.push({ v: r.score, l: '得分' });
    boxes.push({ v: r.combo, l: '最高连击' });
    boxes.push({ v: r.acc + '%', l: '准确度' });
  } else {
    boxes.push({ v: r.bestHold.toFixed(1) + 's', l: '单次最长' });
    boxes.push({ v: '⭐' + r.xp, l: '获得经验' });
  }
  $('#doneGrid').innerHTML = boxes.map(b => '<div class="dbox"><div class="dv">' + b.v + '</div><div class="dl">' + b.l + '</div></div>').join('');

  const tips = [
    '放松比收缩更重要——放松时间要够，肌肉才能恢复弹性。',
    '不要憋气！用鼻子呼吸，肩膀和臀部保持放松。',
    '训练时保持均匀收缩，不需要用最大力气。',
    '建议每天 1–2 次，坚持两周就能感受到明显不同。',
    '训练后温水坐浴放松，帮助肌肉缓解。'
  ];
  $('#doneTip').textContent = '💡 ' + tips[Math.floor(Math.random() * tips.length)];
  showScreen('screen-done');
  Sfx.play('levelup');
}

/* ═══════════ 关卡 ═══════════ */
function levelStars(id) {
  const l = Store.d.levels[id];
  return l ? l.stars : 0;
}
function isLevelUnlocked(id) {
  if (id === 1) return true;
  return levelStars(id - 1) > 0;
}
function renderLevels(sel) {
  const el = $(sel);
  if (!el) return;
  el.innerHTML = LEVELS.map(lv => {
    const st = levelStars(lv.id);
    const unlocked = isLevelUnlocked(lv.id);
    const stars = '★★★'.split('').map((c, i) => i < st ? '<b>' + c + '</b>' : c).join('');
    const bar = Math.min(100, st / 3 * 100);
    return '<button class="lv ' + (unlocked ? '' : 'locked') + '" data-level="' + lv.id + '">' +
      '<span class="lv-no">' + (unlocked ? lv.id : '🔒') + '</span>' +
      '<span class="lv-body"><span class="lv-name">' + lv.name + '</span>' +
      '<span class="lv-meta">' + lv.desc + '</span></span>' +
      (unlocked ? '<span class="lv-stars">' + stars + '</span>' : '<span class="lv-need">需前一关 ★</span>') +
      '<span class="lv-bar" style="width:' + bar + '%"></span></button>';
  }).join('');
  $$('.lv', el).forEach(b => b.addEventListener('click', () => {
    const id = Number(b.dataset.level);
    if (!isLevelUnlocked(id)) { toast('先通过前一关才能解锁哦'); return; }
    startLevel(id);
  }));
}

/* ═══════════ 首页 ═══════════ */
function renderHome() {
  const d = Store.d;
  const t = d.today[todayKey()] || 0;
  $('#todayDone').textContent = String(t);
  const circ = 527.8;
  const goal = 20;
  $('#donutFg').style.strokeDashoffset = String(circ * (1 - clamp(t / goal, 0, 1)));
  $('#heroStats').innerHTML =
    '<div><b>' + d.streak + '</b>连续天数</div>' +
    '<div><b>' + d.totalReps + '</b>累计收缩</div>' +
    '<div><b>' + d.bestHold.toFixed(1) + 's</b>最长保持</div>';
  const bubbles = ['今天也一起加油吧！', '放松时间不要偷懒～', '收缩小腹，不要憋气哦', '你是最棒的小盆！', '坚持两周就有感觉啦'];
  $('#heroBubble').textContent = bubbles[Math.floor(Math.random() * bubbles.length)];
  renderLevels('#levelList');
}

/* ═══════════ 统计 ═══════════ */
function renderStats() {
  const d = Store.d;
  const labels = [], values = [];
  for (let i = 6; i >= 0; i--) {
    const dt = new Date(Date.now() - i * 864e5);
    const k = dt.toISOString().slice(0, 10);
    labels.push(fmtDate(dt));
    values.push(d.today[k] || 0);
  }
  $('#statGrid').innerHTML =
    '<div class="stat-box"><div class="sv">' + d.streak + '</div><div class="sl">连续训练天数</div></div>' +
    '<div class="stat-box"><div class="sv">' + d.totalReps + '</div><div class="sl">累计收缩次数</div></div>' +
    '<div class="stat-box"><div class="sv">' + d.totalHold.toFixed(0) + 's</div><div class="sl">累计收缩时长</div></div>' +
    '<div class="stat-box"><div class="sv">' + d.bestHold.toFixed(1) + 's</div><div class="sl">单次最长保持</div></div>' +
    '<div class="stat-box"><div class="sv">' + d.bestRhythm + '</div><div class="sl">节奏挑战最高分</div></div>' +
    '<div class="stat-box"><div class="sv">' + d.sessions.length + '</div><div class="sl">完成训练次数</div></div>';
  drawWeekChart(labels, values);
  drawHeatmap();
  renderBadges();
}

function drawWeekChart(labels, values) {
  const cv = $('#weekChart');
  if (!cv) return;
  const dpr = window.devicePixelRatio || 1;
  const w = cv.clientWidth || 600;
  const h = 180;
  cv.width = Math.round(w * dpr);
  cv.height = Math.round(h * dpr);
  cv.style.height = h + 'px';
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const max = Math.max(5, Math.max.apply(null, values));
  const padL = 34, padB = 26, padT = 14;
  const cw = (w - padL - 12) / values.length;
  const ch = h - padB - padT;

  ctx.strokeStyle = 'rgba(255,255,255,.06)';
  ctx.fillStyle = 'rgba(147,164,184,.75)';
  ctx.font = '11px system-ui';
  ctx.textAlign = 'right';
  for (let i = 0; i <= 3; i++) {
    const y = padT + ch - (ch * i / 3);
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - 8, y); ctx.stroke();
    ctx.fillText(String(Math.round(max * i / 3)), padL - 7, y + 4);
  }
  const grad = ctx.createLinearGradient(0, padT, 0, padT + ch);
  grad.addColorStop(0, '#3ddc97');
  grad.addColorStop(1, 'rgba(61,220,151,.18)');
  values.forEach((v, i) => {
    const bh = max ? (v / max) * ch : 0;
    const x = padL + i * cw + cw * 0.18;
    const bw = cw * 0.64;
    const y = padT + ch - bh;
    ctx.fillStyle = grad;
    rr(ctx, x, y, bw, Math.max(2, bh), 6);
    ctx.fill();
    if (v > 0) {
      ctx.fillStyle = '#eef4fb';
      ctx.textAlign = 'center';
      ctx.font = 'bold 11px system-ui';
      ctx.fillText(String(v), x + bw / 2, y - 5);
    }
    ctx.fillStyle = 'rgba(147,164,184,.8)';
    ctx.textAlign = 'center';
    ctx.font = '11px system-ui';
    ctx.fillText(labels[i], x + bw / 2, h - 8);
  });
}

/* 打卡热力图：近 5 周 */
function drawHeatmap() {
  const el = $('#heatmap');
  if (!el) return;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  // 定位到本周日，往前推 34 天（5 周 × 7）
  const end = new Date(today);
  end.setDate(end.getDate() + (6 - end.getDay()));
  const start = new Date(end);
  start.setDate(start.getDate() - 34);

  const max = Math.max(1, ...Object.values(Store.d.today || {}));
  let cells = '';
  const monthLabels = new Array(5).fill('');
  let lastMonth = -1;

  for (let i = 0; i < 35; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const key = d.toISOString().slice(0, 10);
    const v = Store.d.today[key] || 0;
    let lv = 0;
    if (v > 0) lv = Math.min(4, Math.ceil(v / max * 4));
    const future = d > today;
    const m = d.getMonth();
    const col = Math.floor(i / 7);
    if (m !== lastMonth && col <= 4 && !monthLabels[col]) {
      monthLabels[col] = (m + 1) + '月';
      lastMonth = m;
    }
    cells += '<div class="hm-cell' + (future ? ' future' : '') + '" data-lv="' + lv +
      '" title="' + (m + 1) + '/' + d.getDate() + ' · ' + v + ' 次"></div>';
  }

  el.innerHTML =
    '<div class="hm-months">' + monthLabels.map(n => '<span>' + n + '</span>').join('') + '</div>' +
    '<div class="hm-body"><div class="hm-days"><span>一</span><span></span><span>三</span><span></span><span>五</span><span></span><span>日</span></div>' +
    '<div class="hm-grid">' + cells + '</div></div>';
}
function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/* ═══════════ 徽章 ═══════════ */
function renderBadges() {
  const got = Store.d.badges || [];
  $('#achGrid').innerHTML = BADGES.map(b => {
    const has = got.indexOf(b.id) >= 0;
    return '<div class="ach ' + (has ? 'got' : '') + '"><div class="ai">' + b.icon + '</div>' +
      '<div class="an">' + b.name + '</div><div class="ad">' + b.desc + '</div></div>';
  }).join('');
}
function checkBadges(r) {
  const d = Store.d;
  const add = id => {
    if (d.badges.indexOf(id) >= 0) return;
    d.badges.push(id);
    const b = BADGES.find(x => x.id === id);
    setTimeout(() => toast('🎖 解锁徽章：' + b.name), 700);
    Sfx.play('levelup');
  };
  if (d.sessions.length >= 1) add('first');
  if (d.streak >= 3) add('streak3');
  if (d.streak >= 7) add('streak7');
  if (d.totalReps >= 50) add('total50');
  if (d.totalReps >= 100) add('rep100');
  if ((r.bestHold || 0) >= 30) add('hold30');
  if ((r.score || 0) >= 1200) add('rhythm');
  if (LEVELS.every(l => levelStars(l.id) >= 3)) add('all3');
}

/* ═══════════ 启动训练 ═══════════ */
function showTrainScreen(isRhythm) {
  showScreen('screen-train');
  $('#blockMain').classList.toggle('hidden', !!isRhythm);
  $('#blockRhythm').classList.toggle('hidden', !isRhythm);
  $('#trainPBar').style.width = '0%';
}

function startLevel(id) {
  const lv = LEVELS.find(l => l.id === id);
  if (!lv) return;
  Sfx.resume();
  Voice.stop();
  Trainer.stop();
  Rhythm.stop();
  Sfx.setAmbient(Store.d.settings.ambient);
  if (Store.d.settings.music) Sfx.startMusic();

  if (lv.mode === 'rhythm') {
    showTrainScreen(true);
    $('#trainModeName').textContent = '节奏挑战';
    $('#trainSubName').textContent = lv.name;
    $('#trainXp').textContent = '0';
    $('#rScore').textContent = '0';
    $('#rCombo').textContent = '0';
    $('#rAcc').textContent = '100%';
    setupRhythmCanvas();
    Rhythm.onDone = r => {
      Sfx.stopMusic();
      const stars = r.acc >= 90 ? 3 : r.acc >= 70 ? 2 : 1;
      r.stars = stars;
      r.levelId = id;
      finishSession(r, stars);
    };
    Rhythm.start({ duration: lv.duration, speed: lv.speed });
  } else {
    showTrainScreen(false);
    Trainer.onDone = r => {
      r.levelId = id;
      r.expected = lv.reps;
      const stars = r.reps >= lv.reps ? 3 : r.reps >= Math.ceil(lv.reps * 0.6) ? 2 : 1;
      finishSession(r, stars);
    };
    Trainer.start({
      mode: 'guided', squeeze: lv.squeeze, relax: lv.relax,
      reps: lv.reps, levelId: id, levelName: lv.name
    });
  }
}

function startFreeMode() {
  Sfx.resume();
  Voice.stop();
  Trainer.stop(); Rhythm.stop();
  showTrainScreen(false);
  Sfx.setAmbient(Store.d.settings.ambient);
  if (Store.d.settings.music) Sfx.startMusic();
  Trainer.onDone = r => { r.levelId = null; finishSession(r, 2); };
  Trainer.start({ mode: 'free', levelName: '自由练习' });
}

function startBreatheMode() {
  Sfx.resume();
  Voice.stop();
  Trainer.stop(); Rhythm.stop();
  showTrainScreen(false);
  Sfx.setAmbient(Store.d.settings.ambient);
  if (Store.d.settings.music) Sfx.startMusic();
  Trainer.onDone = r => { r.levelId = null; r.reps = 0; r.hold = 0; r.bestHold = 0; finishSession(r, 1); };
  Trainer.start({ mode: 'breathe', breatheRounds: 6, levelName: '呼吸冥想' });
}

function startQuick() {
  const next = LEVELS.find(l => isLevelUnlocked(l.id) && levelStars(l.id) < 3) || LEVELS[0];
  startLevel(next.id);
}

function finishSession(r, stars) {
  r.stars = stars;
  lastResult = r;
  Store.addSession({
    t: Date.now(), date: todayKey(), mode: r.mode, reps: r.reps,
    hold: r.hold, bestHold: r.bestHold || r.hold, acc: r.acc == null ? null : r.acc,
    xp: r.xp || 0, stars: stars, levelId: r.levelId || null, score: r.score || 0
  });
  if (r.levelId) {
    const cur = Store.d.levels[r.levelId] || { stars: 0, best: 0 };
    cur.stars = Math.max(cur.stars, stars);
    cur.best = Math.max(cur.best, r.hold || r.score || 0);
    Store.d.levels[r.levelId] = cur;
  }
  checkBadges(r);
  Store.save();
  showDone(r);
  renderHome();
  renderBadges();
}

/* ═══════════ 音频总控 ═══════════ */
function stopAllAudio() {
  Sfx.stopMusic();
  Metronome.stop();
  Voice.stop();
  Sfx.setAmbient('none');
}

/* ═══════════ 事件 ═══════════ */
function setupRhythmCanvas() {
  const cv = $('#rhythmCanvas');
  const dpr = window.devicePixelRatio || 1;
  const w = cv.clientWidth || 700;
  const h = Math.round(w * 0.62);
  cv.width = Math.round(w * dpr);
  cv.height = Math.round(h * dpr);
  cv.style.height = h + 'px';
}

function bindEvents() {
  $$('.nav-btn').forEach(b => b.addEventListener('click', () => navTo(b.dataset.nav)));
  $$('.mode-card').forEach(b => b.addEventListener('click', () => {
    const m = b.dataset.mode;
    if (m === 'guided') startQuick();
    else if (m === 'free') startFreeMode();
    else if (m === 'breathe') startBreatheMode();
    else if (m === 'rhythm') startLevel(6);
  }));
  $('#btnQuickStart').addEventListener('click', startQuick);
  $('#btnFreeMode').addEventListener('click', startFreeMode);
  $('#btnQuit').addEventListener('click', () => {
    Trainer.stop(); Rhythm.stop(); stopAllAudio();
    navTo('home');
  });
  $('#btnDoneHome').addEventListener('click', () => { stopAllAudio(); navTo('home'); });
  $('#btnDoneAgain').addEventListener('click', () => {
    stopAllAudio();
    if (lastResult && lastResult.mode === 'rhythm') startLevel(6);
    else if (lastResult && lastResult.mode === 'free') startFreeMode();
    else startQuick();
  });

  const pad = $('#btnPad');
  const down = e => { e.preventDefault(); Trainer.pressDown(); };
  const up = e => { e.preventDefault(); Trainer.pressUp(); };
  pad.addEventListener('pointerdown', down);
  pad.addEventListener('pointerup', up);
  pad.addEventListener('pointercancel', up);
  pad.addEventListener('pointerleave', up);
  window.addEventListener('pointerup', up);

  window.addEventListener('keydown', e => {
    if (!$('#screen-train').classList.contains('active')) return;
    const k = e.key.toLowerCase();
    if (Rhythm.running) {
      if (k === 'd' || k === 'f') { e.preventDefault(); Rhythm.press(k); }
    } else if (Trainer.running) {
      if (k === ' ') { e.preventDefault(); Trainer.pressDown(); }
      if (k === 'escape') { $('#btnQuit').click(); }
    }
  });
  window.addEventListener('keyup', e => {
    if (!$('#screen-train').classList.contains('active')) return;
    if (e.key === ' ') Trainer.pressUp();
  });

  $('#rhythmCanvas').addEventListener('pointerdown', e => {
    if (!Rhythm.running) return;
    const cv = e.currentTarget;
    const rect = cv.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const x = (e.clientX - rect.left) / rect.width * (cv.width / dpr);
    const y = (e.clientY - rect.top) / rect.height * (cv.height / dpr);
    let best = null, bd = 1e9;
    Rhythm.notes.forEach(n => {
      if (n.judged) return;
      const dd = Math.hypot(n.x - x, n.y - y);
      if (dd < bd) { bd = dd; best = n; }
    });
    if (best && bd < 70) Rhythm.press(best.key);
  });

  const s = Store.d.settings;
  const bindSw = (id, key) => {
    const el = $(id);
    if (!el) return;
    el.checked = !!s[key];
    el.addEventListener('change', () => { s[key] = el.checked; Store.save(); });
  };
  bindSw('#setVoice', 'voice');
  bindSw('#setSfx', 'sfx');
  bindSw('#setMusic', 'music');
  bindSw('#setCue3', 'cue3');
  bindSw('#setHaptic', 'haptic');
  bindSw('#setHighlight', 'highlight');
  bindSw('#setTheme', 'theme');
  bindSw('#setSync', 'sync');
  const amb = $('#setAmbient');
  amb.value = s.ambient;
  amb.addEventListener('change', e => { s.ambient = e.target.value; Store.save(); Sfx.setAmbient(s.ambient); });
  const rate = $('#setRate');
  rate.value = s.rate;
  rate.addEventListener('input', e => { s.rate = Number(e.target.value); Store.save(); });
  const vn = $('#setVoiceName');
  vn.addEventListener('change', e => { s.voiceName = e.target.value; Store.save(); });
  $('#setTheme').addEventListener('change', e => document.body.classList.toggle('theme-phase', e.target.checked));

  $('#btnExport').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(Store.d, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'pc-coach-' + todayKey() + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('数据已导出');
  });
  $('#btnReset').addEventListener('click', () => {
    if (!confirm('确定清空所有训练数据吗？此操作不可恢复。')) return;
    localStorage.removeItem('pcCoach.v1');
    Store.d = JSON.parse(JSON.stringify(DEFAULTS));
    Store.save();
    renderHome(); renderStats();
    toast('数据已清空');
  });

  let rt = null;
  window.addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
      if (Rhythm.running) setupRhythmCanvas();
      if ($('#screen-stats').classList.contains('active')) renderStats();
    }, 200);
  });
}

/* ═══════════ 启动 ═══════════ */
document.addEventListener('DOMContentLoaded', () => {
  Store.load();
  Voice.init();
  bindEvents();
  renderHome();
  renderStats();
  renderBadges();
  document.body.classList.toggle('theme-phase', Store.d.settings.theme);

  const unlock = () => {
    Sfx.resume();
    if (Store.d.settings.music) Sfx.startMusic();
    Voice.say('欢迎回来，准备好开始今天的盆底训练了吗');
    document.removeEventListener('pointerdown', unlock);
  };
  document.addEventListener('pointerdown', unlock, { once: true });
});

