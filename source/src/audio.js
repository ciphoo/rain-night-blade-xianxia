// ============================================================
// 音频：分幕配乐（base64 内联，LRU 解码）+ 程序化分层音效 + 配音 + 雨声 + 混响
// ============================================================
const KEEP = 4;   // 最多同时缓存 4 条解码后的音轨（约 80MB 上限以内）

export class Audio {
  constructor(assets) {
    this.assets = assets || {}; this.ctx = null; this.muted = false;
    this.curName = ''; this.cur = null; this.buffers = {}; this.order = [];
    this.musicVol = 0.46; this.rainK = 1; this.slowK = 0; this.last = {};
  }
  resume() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { this.ctx = new AC({ sampleRate: 32000 }); } catch (e) { try { this.ctx = new AC(); } catch (e2) { return; } }
      this._init();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }
  _init() {
    const c = this.ctx;
    this.comp = c.createDynamicsCompressor();
    this.comp.threshold.value = -14; this.comp.knee.value = 18; this.comp.ratio.value = 5; this.comp.attack.value = 0.004; this.comp.release.value = 0.18;
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(this.comp); this.comp.connect(c.destination);
    this.musTop = Math.min(18000, (c.sampleRate || 48000) / 2);   // 采样率 32k 时奈奎斯特是 16k，写死 18000 会被浏览器夹住并告警
    this.musLP = c.createBiquadFilter(); this.musLP.type = 'lowpass'; this.musLP.frequency.value = this.musTop; this.musLP.Q.value = 0.5;
    this.musGain = c.createGain(); this.musGain.gain.value = this.musicVol;
    this.musGain.connect(this.musLP); this.musLP.connect(this.master);
    this.sfxGain = c.createGain(); this.sfxGain.gain.value = 0.8; this.sfxGain.connect(this.master);
    this.voGain = c.createGain(); this.voGain.gain.value = 1.0; this.voGain.connect(this.master);
    // 混响：指数衰减的噪声脉冲（空旷的竹林）
    const len = Math.floor(c.sampleRate * 1.6), ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) { const t = i / len; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 2.6) * (i < 200 ? i / 200 : 1); }
    }
    this.rev = c.createConvolver(); this.rev.buffer = ir;
    this.revGain = c.createGain(); this.revGain.gain.value = 0.22;
    this.rev.connect(this.revGain); this.revGain.connect(this.master);
    const n = Math.floor(c.sampleRate * 2), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    this._noise = b;
    // 雨：高频沙沙 + 低频轰隆
    this.rainGain = c.createGain(); this.rainGain.gain.value = 0.05 * this.rainK; this.rainGain.connect(this.master);
    const mk = (type, f, q, g) => {
      const s = c.createBufferSource(); s.buffer = b; s.loop = true;
      const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
      const gg = c.createGain(); gg.gain.value = g;
      s.connect(fl); fl.connect(gg); gg.connect(this.rainGain); s.start(0, Math.random());
    };
    mk('highpass', 1500, 0.5, 0.75); mk('lowpass', 420, 0.5, 0.9);
    if (this.curName) { const n2 = this.curName; this.curName = ''; this.music(n2); }
  }
  _load(name, keep) {
    if (this.buffers[name]) return Promise.resolve(this.buffers[name]);
    const url = this.assets[name];
    if (!url || !this.ctx) return Promise.resolve(null);
    const bin = atob(url.slice(url.indexOf(',') + 1)), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return this.ctx.decodeAudioData(u8.buffer).then((buf) => {
      this.buffers[name] = buf;
      // keep：短小的配音常驻缓存，不进配乐的 LRU——否则一句「有人闯寨」就会把正在放的配乐挤掉，换曲时重新解码会卡一下
      if (!keep) { this.order.push(name); while (this.order.length > KEEP) { const o = this.order.shift(); if (o !== name && o !== this.curName) delete this.buffers[o]; } }
      return buf;
    });
  }
  // 预解码（切幕前调用，避免换曲时停顿）
  preload(name) { if (this.ctx && this.assets[name]) this._load(name).catch(() => {}); }
  music(name, opt) {
    if (name === this.curName) return;
    this.curName = name;
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    if (this.cur) {
      const o = this.cur;
      o.g.gain.cancelScheduledValues(t); o.g.gain.setValueAtTime(o.g.gain.value, t); o.g.gain.linearRampToValueAtTime(0, t + 1.3);
      setTimeout(() => { try { o.s.stop(); } catch (e) { /* 已停止 */ } }, 1500);
      this.cur = null;
    }
    this._load(name).then((buf) => {
      if (!buf || this.curName !== name) return;
      const s = c.createBufferSource(); s.buffer = buf; s.loop = true; s.loopStart = 0.05; s.loopEnd = Math.max(0.3, buf.duration - 0.08);
      s.playbackRate.value = 1 - 0.22 * this.slowK;
      const g = c.createGain(), fade = (opt && opt.fade) || 1.2;
      g.gain.setValueAtTime(0, c.currentTime); g.gain.linearRampToValueAtTime(1, c.currentTime + fade);
      s.connect(g); g.connect(this.musGain); s.start(c.currentTime, (opt && opt.at) || 0);
      this.cur = { s, g, name };
    }).catch(() => { /* 解码失败则静音 */ });
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.9; }
  // 压低配乐（大招 / 配音 / 头目登场）
  duck(amt, dur) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, g = this.musGain.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(this.musicVol * (1 - amt), t + 0.04); g.linearRampToValueAtTime(this.musicVol, t + 0.04 + (dur || 0.4));
  }
  // 子弹时间：配乐低通 + 降速
  setSlow(k) {
    if (!this.ctx || Math.abs(k - this.slowK) < 0.02) return;
    this.slowK = k;
    const t = this.ctx.currentTime;
    this.musLP.frequency.setTargetAtTime(this.musTop * Math.pow(0.035, k), t, 0.05);
    if (this.cur) this.cur.s.playbackRate.setTargetAtTime(1 - 0.22 * k, t, 0.06);
  }
  setRain(k) { this.rainK = k; if (this.ctx) this.rainGain.gain.setTargetAtTime(0.05 * k, this.ctx.currentTime, 0.3); }
  vo(name, vol) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const c = this.ctx;
    this._load(name, true).then((buf) => {
      if (!buf) return;
      const s = c.createBufferSource(); s.buffer = buf;
      const g = c.createGain(); g.gain.value = vol || 1;
      s.connect(g); g.connect(this.voGain); g.connect(this.rev); s.start();
      this.duck(0.45, buf.duration + 0.3);
    }).catch(() => {});
  }
  _tone(t, f0, f1, dur, type, vol, rev) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.sfxGain); if (rev) g.connect(this.rev);
    o.start(t); o.stop(t + dur + 0.05);
  }
  _thump(t, f, dur, vol, rev) { this._tone(t, f * 2.2, f, dur, 'sine', vol, rev); }
  _noiseBurst(t, dur, fc, vol, low, rev) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this._noise; s.loop = true;
    const f = c.createBiquadFilter(); f.type = low ? 'lowpass' : 'bandpass'; f.Q.value = low ? 0.5 : 0.9;
    f.frequency.setValueAtTime(fc, t); if (!low) f.frequency.exponentialRampToValueAtTime(Math.max(80, fc * 0.4), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + (low ? 0.08 : 0.008)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.sfxGain); if (rev) g.connect(this.rev);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }
  _whoosh(t, dur, fc, vol) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this._noise; s.loop = true;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.4;
    f.frequency.setValueAtTime(fc * 0.5, t); f.frequency.exponentialRampToValueAtTime(fc * 1.8, t + dur * 0.45); f.frequency.exponentialRampToValueAtTime(fc * 0.6, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.sfxGain); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }
  // 金属鸣响：几个不成倍数的分音
  _ring(t, fs, dur, vol) { for (let i = 0; i < fs.length; i++) this._tone(t, fs[i], fs[i] * 0.985, dur * (1 - i * 0.12), i % 2 ? 'sine' : 'triangle', vol / (1 + i * 0.5)); }
  // 命中：0 轻 1 重 2 轻杀 3 重杀
  _hit(t, k) {
    const heavy = k === 1 || k === 3, kill = k >= 2;
    this._noiseBurst(t, 0.07, 3400, 0.5);
    this._thump(t, heavy ? 100 : 140, heavy ? 0.2 : 0.11, heavy ? 0.95 : 0.6, heavy);
    this._noiseBurst(t, heavy ? 0.2 : 0.12, 800, heavy ? 0.45 : 0.28, true);
    if (heavy) { this._ring(t, [2200, 3300], 0.16, 0.07); this._noiseBurst(t, 0.03, 6000, 0.5); }
    if (kill) { this._thump(t + 0.02, 58, 0.42, 0.9, true); this._noiseBurst(t + 0.02, 0.4, 420, 0.4, true, true); }
  }
  sfx(name, arg) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime, L = this.last;
    if (L[name] !== undefined && t - L[name] < 0.03) return;
    L[name] = t;
    switch (name) {
      case 'swing': this._whoosh(t, arg === 2 ? 0.2 : 0.12, arg === 2 ? 800 : 1500, arg === 2 ? 0.3 : 0.2); if (arg === 2) this._whoosh(t + 0.03, 0.16, 2200, 0.14); break;
      case 'hit': this._hit(t, arg | 0); break;
      case 'dash': this._whoosh(t, 0.26, 2200, 0.38); this._thump(t, 80, 0.12, 0.3); break;
      case 'hurt': this._thump(t, 60, 0.3, 0.8, true); this._tone(t, 180, 90, 0.25, 'sawtooth', 0.22); this._noiseBurst(t, 0.12, 1200, 0.3); break;
      case 'perfect': this._tone(t, 880, 1760, 0.35, 'sine', 0.26, true); this._tone(t + 0.05, 1320, 2640, 0.4, 'sine', 0.16, true); this._whoosh(t, 0.5, 600, 0.25); break;
      case 'ready': this._tone(t, 660, 990, 0.3, 'triangle', 0.22, true); break;
      case 'pickup': this._tone(t, 784, 784, 0.12, 'sine', 0.28); this._tone(t + 0.09, 1175, 1175, 0.24, 'sine', 0.28, true); break;
      case 'deflect': this._ring(t, [2400, 3600, 5100], 0.2, 0.14); this._noiseBurst(t, 0.05, 5000, 0.22); break;
      case 'arrow': this._whoosh(t, 0.14, 3200, 0.18); break;
      case 'draw': this._tone(t, 220, 330, 0.5, 'triangle', 0.06); break;
      case 'wind': this._tone(t, 300, 520, 0.35, 'sawtooth', 0.05); break;
      case 'glint': this._tone(t, 3000, 4200, 0.16, 'sine', 0.14, true); break;
      case 'throw': this._whoosh(t, 0.2, 700, 0.2); break;
      case 'boom': this._thump(t, 55, 0.55, 1.0, true); this._noiseBurst(t, 0.5, 500, 0.6, true, true); this._noiseBurst(t, 0.08, 2400, 0.4); break;
      case 'slam': this._thump(t, 42, 0.7, 1.0, true); this._noiseBurst(t, 0.55, 300, 0.65, true, true); break;
      case 'palm': this._whoosh(t, 0.34, 500, 0.4); this._thump(t + 0.02, 70, 0.3, 0.7, true); break;
      case 'thunder': this._noiseBurst(t, 2.8, 170, 0.55, true, true); this._noiseBurst(t, 0.25, 900, 0.2, true); break;
      case 'bolt': this._noiseBurst(t, 0.5, 1200, 0.5, false, true); this._thump(t, 70, 0.4, 0.6, true); break;
      case 'ult': this._whoosh(t, 0.5, 1200, 0.4); this._tone(t, 220, 880, 0.5, 'sawtooth', 0.12, true); this.duck(0.6, 1.2); break;
      case 'ultCut': this._whoosh(t, 0.09, 2600, 0.24); this._noiseBurst(t, 0.04, 5000, 0.2); break;
      case 'sheath': this._whoosh(t, 0.22, 3600, 0.16); this._ring(t + 0.2, [1900, 2850], 0.3, 0.14); this._noiseBurst(t + 0.22, 0.05, 2500, 0.3); break;
      case 'clear': [523, 659, 784, 1047].forEach((f, i) => this._tone(t + i * 0.11, f, f, 0.4, 'triangle', 0.18, true)); break;
      case 'dead': this._tone(t, 220, 55, 1.2, 'sawtooth', 0.26, true); this._thump(t, 50, 0.9, 0.7, true); break;
      case 'roar': this._tone(t, 110, 70, 0.9, 'sawtooth', 0.36, true); this._noiseBurst(t, 0.9, 400, 0.4, true, true); break;
      case 'bossWind': this._tone(t, 160, 300, 0.6, 'sawtooth', 0.09); break;
      case 'bossSwing': this._whoosh(t, 0.3, 500, 0.45); this._thump(t, 60, 0.2, 0.4); break;
      case 'block': this._ring(t, [520, 783, 1240], 0.18, 0.2); this._noiseBurst(t, 0.08, 3500, 0.3); break;
      case 'qi': this._whoosh(t, 0.3, 1800, 0.3); this._tone(t, 1200, 2400, 0.25, 'sine', 0.1, true); break;
      case 'drum': this._thump(t, 92, 0.36, 0.9, true); this._noiseBurst(t, 0.16, 380, 0.4, true); this._thump(t + 0.17, 78, 0.45, 0.7, true); this._noiseBurst(t + 0.17, 0.2, 320, 0.3, true); break;
      case 'step': this._noiseBurst(t, 0.05, 1900, 0.06); this._thump(t, 120, 0.04, 0.05); break;
      case 'click': this._tone(t, 900, 900, 0.05, 'square', 0.07); break;
    }
  }
}
