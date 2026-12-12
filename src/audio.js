/* 声音：真实猫叫 / 呼噜采样 + WebAudio 合成兜底；咬小鱼干还是合成。 */
(function () {
  'use strict';

  class MaoSound {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.purrGain = null;
      this.purrFilter = null;
      this.enabled = true;
      this.level = 0;
      this.target = 0;
      this.lastMeow = 0;
      this.samples = { meows: [], purrs: [] };
      this.samplesLoading = false;
      this.samplesLoaded = false;
      this.realPurr = null;
      this.realPurrGain = null;
      this.lastVoice = 0;
    }

    ensure() {
      if (this.ctx) return this.ctx;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        this.ctx = new AC();
      } catch (err) {
        return null;
      }
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.85;
      this.master.connect(this.ctx.destination);
      this.buildPurr();
      this.setLevel(this.target, true);
      return this.ctx;
    }

    async resume() {
      const ctx = this.ensure();
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        try { await ctx.resume(); } catch (err) { /* ignore */ }
      }
      this.loadSamples();
    }

    async loadSamples() {
      if (this.samplesLoading || this.samplesLoaded) return;
      const ctx = this.ensure();
      if (!ctx) return;
      this.samplesLoading = true;
      const files = [
        'meow-1.mp3', 'meow-2.mp3', 'meow-3.mp3', 'meow-4.mp3', 'meow-5.mp3',
        'purr-1.mp3', 'purr-2.mp3'
      ];
      try {
        const buffers = await Promise.all(files.map(async (name) => {
          const res = await fetch('assets/sounds/' + name);
          if (!res.ok) throw new Error('sound ' + name + ' ' + res.status);
          const data = await res.arrayBuffer();
          return await new Promise((resolve, reject) => {
            ctx.decodeAudioData(data, resolve, reject);
          });
        }));
        this.samples.meows = buffers.slice(0, 5);
        this.samples.purrs = buffers.slice(5);
        this.samplesLoaded = true;
        this.startRealPurr();
      } catch (err) {
        // file:// 或者网络失败：继续用合成声音
        this.samplesLoaded = false;
      } finally {
        this.samplesLoading = false;
      }
    }

    startRealPurr() {
      if (!this.ctx || !this.samples.purrs.length) return;
      if (this.realPurr) return;
      const ctx = this.ctx;
      const buffer = this.samples.purrs[Math.floor(Math.random() * this.samples.purrs.length)];
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      filter.Q.value = 0.4;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.master);
      src.start();
      this.realPurr = src;
      this.realPurrGain = gain;
      // 真呼噜接上后，合成呼噜退居兜底
      if (this.purrGain) this.purrGain.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
      this.setLevel(this.target, true);
    }

    playSample(buffer, gainValue, rate) {
      if (!this.ctx || !buffer) return;
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = rate;
      const g = this.ctx.createGain();
      g.gain.value = gainValue;
      src.connect(g).connect(this.master);
      src.start();
    }

    buildPurr() {
      const ctx = this.ctx;
      const sr = ctx.sampleRate;
      const dur = 2;
      const len = Math.floor(sr * dur);
      const buffer = ctx.createBuffer(1, len, sr);
      const data = buffer.getChannelData(0);
      // 布朗噪声 + 26Hz 振幅调制 + 48Hz 低频正弦：像贴着胸腔听到的呼噜
      let brown = 0, lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const white = Math.random() * 2 - 1;
        brown = (brown + 0.035 * white) / 1.035;
        lp += (brown - lp) * 0.085;
        const mod = 0.52 + 0.48 * Math.sin(2 * Math.PI * 26 * t);
        const throat = Math.sin(2 * Math.PI * 48 * t) * 0.18 * mod;
        const breath = Math.sin(2 * Math.PI * 3.1 * t) * 0.06;
        data[i] = (lp * 2.6 * mod + throat + breath * mod) * 0.55;
      }
      // 首尾交叉淡化，循环无缝
      const fade = Math.floor(sr * 0.06);
      for (let i = 0; i < fade; i++) {
        const k = i / fade;
        data[i] *= k;
        data[len - 1 - i] *= k;
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 520;
      filter.Q.value = 0.6;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.master);
      src.start();
      this.purrGain = gain;
      this.purrFilter = filter;
    }

    setEnabled(on) {
      this.enabled = !!on;
      if (!this.enabled) this.setLevel(0, true);
      if (this.ctx && this.master) {
        this.master.gain.setTargetAtTime(this.enabled ? 0.85 : 0, this.ctx.currentTime, 0.08);
      }
    }

    setLevel(value, immediate) {
      this.target = this.enabled ? Math.max(0, Math.min(1, value)) : 0;
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      if (this.realPurrGain) {
        const gain = this.target * 0.5;
        if (immediate) {
          this.realPurrGain.gain.cancelScheduledValues(now);
          this.realPurrGain.gain.setValueAtTime(gain, now);
        } else {
          this.realPurrGain.gain.setTargetAtTime(gain, now, 0.18);
        }
        if (this.purrGain) this.purrGain.gain.setTargetAtTime(0, now, 0.15);
        return;
      }
      if (!this.purrGain) return;
      const gain = this.target * 0.5;
      if (immediate) {
        this.purrGain.gain.cancelScheduledValues(now);
        this.purrGain.gain.setValueAtTime(gain, now);
      } else {
        this.purrGain.gain.setTargetAtTime(gain, now, 0.16);
        this.purrFilter.frequency.setTargetAtTime(430 + this.target * 260, now, 0.25);
      }
    }

    tone(opts) {
      if (!this.enabled) return;
      const ctx = this.ensure();
      if (!ctx) return;
      const { freq = 600, to = 800, dur = 0.32, type = 'triangle', gain = 0.12, delay = 0, filter = 1500 } = opts;
      const t0 = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const bp = ctx.createBiquadFilter();
      osc.type = type;
      bp.type = 'bandpass';
      bp.frequency.value = filter;
      bp.Q.value = 1.1;
      osc.frequency.setValueAtTime(freq, t0);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, to), t0 + dur * 0.85);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain, t0 + Math.min(0.05, dur * 0.2));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(bp).connect(g).connect(this.master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    }

    meow(pitch = 1) {
      if (!this.enabled) return;
      const ctx = this.ensure();
      if (!ctx) return;
      const now = performance.now();
      if (now - this.lastMeow < 380) return;
      this.lastMeow = now;
      if (this.samplesLoaded && this.samples.meows.length) {
        const buf = this.samples.meows[Math.floor(Math.random() * this.samples.meows.length)];
        this.playSample(buf, 0.52, (0.96 + Math.random() * 0.08) * (pitch || 1));
        return;
      }
      this.tone({ freq: 520 * pitch, to: 880 * pitch, dur: 0.16, gain: 0.09, filter: 1200 });
      this.tone({ freq: 880 * pitch, to: 470 * pitch, dur: 0.26, gain: 0.08, filter: 1600, delay: 0.13 });
    }

    trill() {
      if (!this.enabled) return;
      const ctx = this.ensure();
      if (!ctx) return;
      if (this.samplesLoaded && this.samples.meows.length) {
        // 用短促的“喵/咕噜”采样当颤音，优先选最短的两条
        const short = this.samples.meows.slice().sort((a, b) => a.duration - b.duration).slice(0, 2);
        const buf = short[Math.floor(Math.random() * short.length)];
        this.playSample(buf, 0.34, 1.12);
        return;
      }
      this.tone({ freq: 780, to: 1180, dur: 0.08, gain: 0.06, filter: 1800 });
      this.tone({ freq: 900, to: 1320, dur: 0.08, gain: 0.05, filter: 2000, delay: 0.09 });
      this.tone({ freq: 820, to: 1200, dur: 0.1, gain: 0.045, filter: 1900, delay: 0.18 });
    }

    crunch() {
      if (!this.enabled) return;
      const ctx = this.ensure();
      if (!ctx) return;
      for (let i = 0; i < 3; i++) {
        const t0 = ctx.currentTime + i * 0.11;
        const len = Math.floor(ctx.sampleRate * 0.05);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let j = 0; j < len; j++) {
          const env = Math.pow(1 - j / len, 2.2);
          d[j] = (Math.random() * 2 - 1) * env;
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 1600;
        const g = ctx.createGain();
        g.gain.value = 0.16;
        src.connect(hp).connect(g).connect(this.master);
        src.start(t0);
      }
    }

    jingle() {
      this.tone({ freq: 1900, to: 2350, dur: 0.09, gain: 0.028, filter: 4200, type: 'sine' });
      this.tone({ freq: 2400, to: 2000, dur: 0.14, gain: 0.02, filter: 4200, type: 'sine', delay: 0.07 });
    }

    tap() {
      this.tone({ freq: 300, to: 180, dur: 0.1, gain: 0.05, filter: 700, type: 'sine' });
    }
  }

  window.MAO = window.MAO || {};
  window.MAO.Sound = MaoSound;
})();
