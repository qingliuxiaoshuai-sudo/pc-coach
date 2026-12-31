/* ══════════════════════════════════════════════════
   音效引擎 v2 —— 小黄人风格
   语音口令 + 拟声 babble + 节拍音乐 + 环境音
   ══════════════════════════════════════════════════ */

/* 小黄人式拟声：短促音节串，听起来像 ba-da-la */
const Babble = {
  /* 用基频 + 共振峰滤波模拟小黄人说话的"哔哔"声 */
  syllable(freq, dur, when, vol) {
    const S = Sfx;
    if (!S.ctx) return;
    const t0 = S.ctx.currentTime + when;
    const o = S.ctx.createOscillator();
    const f = S.ctx.createBiquadFilter();
    const g = S.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(freq, t0);
    o.frequency.linearRampToValueAtTime(freq * 1.25, t0 + dur * 0.5);
    o.frequency.linearRampToValueAtTime(freq * 0.85, t0 + dur);
    f.type = 'bandpass';
    f.Q.value = 5;
    f.frequency.setValueAtTime(700 + freq * 1.4, t0);
    f.frequency.linearRampToValueAtTime(420 + freq, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.14, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(f); f.connect(g); g.connect(S.master);
    o.start(t0); o.stop(t0 + dur + 0.02);
  },

  /* 一组随机音节，像小黄人在说话 */
  chatter(count, baseFreq, spread, vol) {
    if (!Sfx.ctx) return;
    const n = count || 3;
    let t = 0;
    for (let i = 0; i < n; i++) {
      const dur = 0.07 + Math.random() * 0.06;
      const f = baseFreq * (1 + (Math.random() - 0.5) * (spread || 0.4));
      this.syllable(f, dur, t, vol);
      t += dur + 0.02;
    }
    return t;
  },

  /* 各阶段的标志性拟声 */
  forPhase(phase) {
    switch (phase) {
      case 'squeeze':
        this.syllable(180, 0.22, 0, 0.16);
        this.syllable(240, 0.18, 0.16, 0.13);
        break;
      case 'hold':
        this.syllable(420, 0.14, 0, 0.11);
        this.syllable(470, 0.14, 0.13, 0.10);
        break;
      case 'relax':
        this.syllable(520, 0.14, 0, 0.11);
        this.syllable(380, 0.20, 0.12, 0.12);
        break;
      case 'prepare':
        this.chatter(3, 340, 0.3, 0.10);
        break;
      case 'count':
        this.syllable(880, 0.09, 0, 0.11);
        break;
      case 'hit':
        this.syllable(700, 0.07, 0, 0.12);
        break;
      case 'miss':
        this.syllable(150, 0.20, 0, 0.13);
        break;
      case 'cheer':
        this.chatter(5, 520, 0.45, 0.13);
        break;
    }
  }
};

window.Babble = Babble;

/* 节拍器：给节奏挑战打拍子 */
const Metronome = {
  on: false, timer: null, bpm: 96, step: 0,
  start(bpm) {
    this.stop();
    this.bpm = bpm || 96;
    this.step = 0;
    this.on = true;
    const beatMs = 60000 / this.bpm;
    const tick = () => {
      if (!this.on) return;
      const s = this.step % 4;
      Sfx.tone(s === 0 ? 1600 : 1100, 0.045, 'square', s === 0 ? 0.09 : 0.045);
      this.step++;
    };
    tick();
    this.timer = setInterval(tick, beatMs);
  },
  stop() {
    this.on = false;
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
  }
};

window.Metronome = Metronome;
