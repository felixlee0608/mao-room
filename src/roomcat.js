/* 真猫小房间：一只真实的灰白猫在侧视房间里走动。
   猫是透明 WebM 视频（走路/待机）+ 一张翻肚皮照片；房间是 Canvas 画的。 */
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rand = (a, b) => a + Math.random() * (b - a);
  const seedOf = (p) => (p && p.seed) || 0;

  const LEVELS = [
    { at: 0, name: '初识', note: '它还在打量这个房间' },
    { at: 60, name: '好奇', note: '它愿意走过来闻闻你' },
    { at: 180, name: '放松', note: '它在你面前打了个哈欠' },
    { at: 380, name: '亲昵', note: '它开始用尾巴扫你的手' },
    { at: 700, name: '信赖', note: '你一蹲下，它就翻肚皮' },
    { at: 1200, name: '眷恋', note: '它认定了这个房间和你' }
  ];

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error('image failed'));
      im.src = src;
    });
  }

  async function loadVideo(src) {
    return new Promise((resolve, reject) => {
      const v = document.createElement('video');
      v.src = src;
      v.muted = true;
      v.loop = true;
      v.playsInline = true;
      v.preload = 'auto';
      v.addEventListener('loadeddata', () => resolve(v), { once: true });
      v.addEventListener('error', () => reject(new Error('video failed')), { once: true });
      v.load();
    });
  }

  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  class RoomCat {
    constructor(opts) {
      opts = opts || {};
      this.onEvent = opts.onEvent || function () {};
      this.theme = 'light';
      this.roomLight = true;
      this.lightMix = 0;
      this.reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      this.ready = false;
      this.w = 1000; this.h = 640; this.dpr = 1;
      this.time = 0;
      this.floorY = 0;
      this.spriteH = 0; this.spriteW = 0;
      this.bellyScale = 1; this.bellyW = 0; this.bellyH = 0;
      this.minX = 0; this.maxX = 0;
      this.walkSpeed = 90;
      this.runSpeed = 260;
      this.jumpPlan = null;
      this.jumpT = 0;
      this.jumpOffset = 0;
      this.jumpScale = 1;
      this.handA = 0;
      this.handX = 0;
      this.handY = 0;
      this.handEl = null;
      this.cat = {
        x: 500, target: 500, dir: -1, state: 'idle', idleT: 0,
        petTime: 0, bellyT: 0, autoT: 0
      };
      this.profiles = {
        ahui: {
          id: 'ahui', name: '阿灰', breed: '灰白', walk: true,
          defaultState: 'idle', poses: ['idle', 'belly'],
          poseNames: { idle: '站好', belly: '翻肚皮' },
          hint: '点点地板，让它走过来'
        },
        xiaoju: {
          id: 'xiaoju', name: '小橘', breed: '橘猫', walk: true,
          defaultState: 'sit', poses: ['sit', 'lie', 'groom'],
          poseNames: { sit: '坐好', lie: '趴下', groom: '舔毛' },
          hint: '点点地板，它会跑过去 · 跨过茶几会跳'
        },
        blue: {
          id: 'blue', name: '灰虎', breed: '狸花猫', walk: true, baseFacesRight: true,
          defaultState: 'idle', poses: ['idle'], poseNames: { idle: '待着' },
          hint: '点点地板，灰虎会跑过去 · 跨过茶几会跳',
          photo: 'assets/breed-brit.png', video: 'assets/breed-brit-walk.webm', videoPoster: 'assets/breed-brit-walk.png', seed: 1.1,
          poses: ['idle', 'photo'], poseNames: { idle: '走/站', photo: '趴着' },
          mood: '灰虎在沙发上待着，眼睛半睁'
        },
        persian: {
          id: 'persian', name: '波斯', breed: '波斯猫', walk: true, baseFacesRight: true,
          defaultState: 'idle', poses: ['idle'], poseNames: { idle: '待着' },
          hint: '点点地板，波斯会跑过去 · 跨过茶几会跳',
          photo: 'assets/breed-pers-walk.png', video: 'assets/breed-pers-walk.webm', videoPoster: 'assets/breed-pers-walk.png', seed: 4.2,
          poses: ['idle', 'photo'], poseNames: { idle: '走/站', photo: '趴着' },
          mood: '波斯在打盹，扁扁的脸埋在毛里'
        },
        bengal: {
          id: 'bengal', name: '豹猫', breed: '孟加拉豹猫', walk: true,
          defaultState: 'idle', poses: ['idle'], poseNames: { idle: '待着' },
          hint: '点点地板，豹猫会跑过去 · 跨过茶几会跳',
          photo: 'assets/breed-bengal.png', video: 'assets/breed-bengal-walk.webm', videoPoster: 'assets/breed-bengal-walk.png', seed: 6.3,
          poses: ['idle', 'photo'], poseNames: { idle: '走/站', photo: '趴着' },
          mood: '豹猫在巡视领地，花纹像小豹子'
        }
      };
      this.breedIds = ['blue', 'persian', 'bengal'];
      this.breedImgs = {};
      this.catId = 'ahui';
      this.profile = this.profiles.ahui;
      this.pose = 'idle';
      this.xiaojuPosters = {};
      this.pointer = { x: -999, y: -999, px: -999, py: -999, t: 0, inside: false, down: false };
      this.petting = false;
      this.lastPet = -99;
      this.lastPetEnd = -99;
      this.petCd = 0;
      this.bliss = 0;
      this.over = 0;
      this.purr = 0;
      this.purrRaw = 0;
      this.refuse = 0;
      this.shake = 0;
      this.bond = 0;
      this.levelIndex = 0;
      this.hearts = [];
      this.sparkles = [];
      this.touches = [];
      this.rings = [];
      this.heartCd = 0;
      this.ringCd = 0;
      this.sayCd = 0;
      this.lastWord = '';
      this.treat = null;
      this.feedCd = 0;
      this.auto = null;
      this.autoPoint = null;
      this.hover = false;
      this.glow = 0;
      this.videos = {};
      this.activeVideo = null;
      this.roomBg = null;
      this.tableImg = null;
      this.tableWorld = null;
      this.worldW = 1000;
      this.stageW = 1000;
      this.camX = 0;
      this.dust = [];
      this.initialized = false;
    }

    async load() {
      const [walk, idle, belly, xjSit, xjLie, xjGroom, xjRun] = await Promise.all([
        loadVideo('assets/walk.webm').catch(() => null),
        loadVideo('assets/idle.webm').catch(() => null),
        loadImage('assets/belly.png').catch(() => null),
        loadVideo('assets/xiaoju-sit.webm').catch(() => null),
        loadVideo('assets/xiaoju-lie.webm').catch(() => null),
        loadVideo('assets/xiaoju-groom.webm').catch(() => null),
        loadVideo('assets/xiaoju-run.webm').catch(() => null)
      ]);
      this.videos = {
        ahui: { walk, idle },
        xiaoju: { sit: xjSit, lie: xjLie, groom: xjGroom, run: xjRun }
      };
      this.bellyImg = belly;
      this.poster = await loadImage('assets/cat-poster.png').catch(() => null);
      this.xiaojuPosters = {
        sit: await loadImage('assets/xiaoju-sit.png').catch(() => null),
        lie: await loadImage('assets/xiaoju-lie.png').catch(() => null),
        groom: await loadImage('assets/xiaoju-groom.png').catch(() => null),
        run: await loadImage('assets/xiaoju-run.png').catch(() => null)
      };
      this.roomImg = await loadImage('assets/room.jpg').catch(() => null);
      this.tableImg = await loadImage('assets/table.png').catch(() => null);
      this.handOpenImg = await loadImage('assets/hand-open.png').catch(() => null);
      this.handGripImg = await loadImage('assets/hand-grip.png').catch(() => null);
      this.handImg = this.handOpenImg;
      const breedFiles = {
        blue: 'brit', siam: 'siam', maine: 'maine',
        persian: 'pers-walk', sphynx: 'sphynx', bengal: 'bengal'
      };
      for (const id of this.breedIds) {
        const img = await loadImage(`assets/breed-${breedFiles[id]}.png`).catch(() => null);
        this.breedImgs[id] = img;
        if (img) this.profiles[id].photoImg = img;
        const prof = this.profiles[id];
        if (prof.video) {
          prof.videoEl = await loadVideo(prof.video).catch(() => null);
          prof.videoPosterImg = await loadImage(prof.videoPoster).catch(() => null);
        }
      }
      const ua = navigator.userAgent;
      const isSafari = /Safari/.test(ua) && !/Chrome|CriOS|Chromium|Edg|OPR|Firefox|FxiOS/.test(ua);
      this.alpha = !isSafari && !!(walk && idle && document.createElement('video').canPlayType('video/webm; codecs="vp9"'));
      // 先静音播放一下，确保后续 drawImage 有帧
      try {
        for (const v of [walk, idle, xjSit, xjLie, xjGroom, xjRun]) {
          if (v) { await v.play(); v.pause(); }
        }
      } catch (e) { /* ignore */ }
      this.ready = true;
      return this;
    }

    allVideos() {
      return [
        ...Object.values(this.videos.ahui || {}),
        ...Object.values(this.videos.xiaoju || {}),
        ...this.breedIds.map((id) => this.profiles[id] && this.profiles[id].videoEl)
      ].filter(Boolean);
    }

    resize(w, h, dpr) {
      this.w = w; this.h = h; this.dpr = dpr;
      this.stageW = w;
      this.worldW = Math.min(2800, Math.max(1400, Math.round(w * 1.65)));
      this.floorY = h * 0.87;
      this.spriteH = Math.min(h * 0.28, w * 0.55 * 557 / 780);
      this.spriteW = this.spriteH * (780 / 557);
      this.bellyScale = this.spriteH / 557 * 0.72;
      this.bellyW = 1000 * this.bellyScale;
      this.bellyH = 667 * this.bellyScale;
      this.minX = Math.max(this.spriteW / 2 + 10, this.worldW * 0.12);
      this.maxX = Math.min(this.worldW - this.spriteW / 2 - 10, this.worldW * 0.88);
      this.walkSpeed = Math.max(62, w * 0.075);
      this.runSpeed = Math.max(210, w * 0.2);
      this.jumpOffset = 0;
      this.jumpScale = 1;
      this.jumpPlan = null;
      if (!this.initialized) {
        this.cat.x = this.cat.target = this.worldW * 0.62;
        this.initialized = true;
      } else {
        this.cat.x = clamp(this.cat.x, this.minX, this.maxX);
        this.cat.target = clamp(this.cat.target, this.minX, this.maxX);
      }
      this.camX = clamp(this.cat.x - w * 0.70, 0, this.worldW - w);
      this.buildRoom();
      this.buildDust();
    }

    /* ---------- 房间 ---------- */
    buildDust() {
      this.dust = [];
      for (let i = 0; i < 26; i++) {
        this.dust.push({ x: rand(0, 1), y: rand(0.12, 0.78), r: rand(0.6, 1.8), sp: rand(0.006, 0.02), ph: rand(0, TAU), a: rand(0.12, 0.36) });
      }
    }

    buildRoom() {
      const w = this.worldW, h = this.h, floorY = this.floorY;
      const c = document.createElement('canvas');
      c.width = Math.round(w * this.dpr);
      c.height = Math.round(h * this.dpr);
      const g = c.getContext('2d');
      g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      const dark = this.theme === 'dark';

      if (this.roomImg) {
        // 真实房间照片：失焦 + 压暗 + 暗角，猫是画面里唯一清晰的东西
        const im = this.roomImg;
        const scale = Math.max(w / im.width, h / im.height);
        const dw = im.width * scale, dh = im.height * scale;
        g.filter = 'blur(2.2px) saturate(0.92) contrast(1.02)';
        g.drawImage(im, (w - dw) / 2, (h - dh) / 2, dw, dh);
        g.filter = 'none';
        const shade = g.createLinearGradient(0, 0, 0, h);
        if (dark) {
          shade.addColorStop(0, 'rgba(7,14,25,0.66)');
          shade.addColorStop(0.5, 'rgba(9,17,28,0.55)');
          shade.addColorStop(1, 'rgba(5,9,16,0.72)');
        } else {
          shade.addColorStop(0, 'rgba(255,239,218,0.16)');
          shade.addColorStop(0.45, 'rgba(255,240,220,0.04)');
          shade.addColorStop(1, 'rgba(40,24,12,0.28)');
        }
        g.fillStyle = shade;
        g.fillRect(0, 0, w, h);
        // 暗角
        const vg = g.createRadialGradient(w * 0.5, h * 0.45, Math.min(w, h) * 0.25, w * 0.5, h * 0.5, Math.max(w, h) * 0.7);
        vg.addColorStop(0, 'rgba(0,0,0,0)');
        vg.addColorStop(1, dark ? 'rgba(0,0,0,0.55)' : 'rgba(50,30,16,0.28)');
        g.fillStyle = vg;
        g.fillRect(0, 0, w, h);
        // 地面的一点暖光，帮助猫落地
        const fg = g.createLinearGradient(0, this.floorY - h * 0.06, 0, h);
        fg.addColorStop(0, 'rgba(255,239,214,0)');
        fg.addColorStop(1, dark ? 'rgba(255,210,150,0.08)' : 'rgba(255,239,214,0.14)');
        g.fillStyle = fg;
        g.fillRect(0, this.floorY - h * 0.06, w, h);
        const sc = Math.max(w / im.width, h / im.height);
        const dw2 = im.width * sc, dh2 = im.height * sc;
        const ox = (w - dw2) / 2, oy = (h - dh2) / 2;
        // 茶几在照片里的位置（2200×1448 原图），切成带 alpha 的前景层
        this.tableWorld = {
          x: ox + 594 * sc,
          y: oy + 927 * sc,
          w: 682 * sc,
          h: 507 * sc
        };
        this.roomBg = c;
        return;
      }

      // 墙
      const wall = g.createLinearGradient(0, 0, 0, floorY);
      if (dark) { wall.addColorStop(0, '#182a34'); wall.addColorStop(0.7, '#14232c'); wall.addColorStop(1, '#0f1b23'); }
      else { wall.addColorStop(0, '#f7ecdd'); wall.addColorStop(0.65, '#f1e1cc'); wall.addColorStop(1, '#e8d3ba'); }
      g.fillStyle = wall;
      g.fillRect(0, 0, w, floorY);

      // 护墙板
      g.fillStyle = dark ? '#1b3039' : '#e6d0b6';
      g.fillRect(0, floorY - h * 0.13, w, h * 0.13);
      g.strokeStyle = dark ? 'rgba(255,255,255,0.06)' : 'rgba(120,86,54,0.15)';
      g.lineWidth = 1.5;
      for (let x = w * 0.04; x < w; x += w * 0.115) {
        g.beginPath(); g.moveTo(x, floorY - h * 0.125); g.lineTo(x, floorY - h * 0.015); g.stroke();
      }
      g.strokeStyle = dark ? 'rgba(255,255,255,0.1)' : 'rgba(255,250,240,0.7)';
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(0, floorY - h * 0.135); g.lineTo(w, floorY - h * 0.135); g.stroke();

      // 窗
      const wx = w * 0.055, wy = h * 0.1, ww = w * 0.27, wh = h * 0.47;
      g.save();
      const wg = g.createLinearGradient(wx, wy, wx, wy + wh);
      if (dark) { wg.addColorStop(0, '#0c1a2b'); wg.addColorStop(0.6, '#112b3b'); wg.addColorStop(1, '#1a3341'); }
      else { wg.addColorStop(0, '#dcebe2'); wg.addColorStop(0.45, '#b9d2b7'); wg.addColorStop(1, '#96b68d'); }
      g.fillStyle = wg;
      rr(g, wx, wy, ww, wh, Math.min(ww, wh) * 0.28);
      g.fill();
      g.clip();
      // 窗外树影
      g.filter = 'blur(18px)';
      const blob = dark ? ['#1d3a42', '#244a4c', '#2b4e4c'] : ['#9fbd91', '#7fa174', '#c5d8b3', '#e8e3b6'];
      for (let i = 0; i < 12; i++) {
        g.fillStyle = blob[i % blob.length];
        g.globalAlpha = 0.55;
        g.beginPath();
        g.ellipse(wx + rand(0, 1) * ww, wy + rand(0.15, 0.9) * wh, rand(18, 55), rand(14, 40), rand(0, 3), 0, TAU);
        g.fill();
      }
      g.filter = 'none';
      g.globalAlpha = 1;
      // 窗光
      const beam = g.createLinearGradient(wx, wy, wx + ww, wy + wh);
      beam.addColorStop(0, dark ? 'rgba(140,180,210,0.12)' : 'rgba(255,250,225,0.5)');
      beam.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = beam;
      g.fillRect(wx, wy, ww, wh);
      g.restore();
      // 窗框
      g.strokeStyle = dark ? '#314b55' : '#c9a982';
      g.lineWidth = Math.max(5, w * 0.006);
      rr(g, wx, wy, ww, wh, Math.min(ww, wh) * 0.28);
      g.stroke();
      g.lineWidth = Math.max(3, w * 0.0035);
      g.beginPath();
      g.moveTo(wx + ww * 0.5, wy + 6); g.lineTo(wx + ww * 0.5, wy + wh - 6);
      g.moveTo(wx + 8, wy + wh * 0.5); g.lineTo(wx + ww - 8, wy + wh * 0.5);
      g.stroke();
      // 窗台
      g.fillStyle = dark ? '#2b414a' : '#d8bd9c';
      rr(g, wx - 12, wy + wh - 4, ww + 24, 14, 7);
      g.fill();
      // 窗帘
      for (const side of [-1, 1]) {
        const cx = wx + (side < 0 ? -14 : ww + 14);
        g.fillStyle = dark ? 'rgba(60,86,96,0.55)' : 'rgba(220,188,156,0.75)';
        g.beginPath();
        g.moveTo(cx, wy - 18);
        g.quadraticCurveTo(cx + side * 30, wy + wh * 0.4, cx + side * 10, wy + wh + 30);
        g.lineTo(cx + side * 34, wy + wh + 30);
        g.quadraticCurveTo(cx + side * 52, wy + wh * 0.4, cx + side * 30, wy - 18);
        g.closePath();
        g.fill();
      }

      // 墙上的画
      const px = w * 0.37, py = h * 0.16, pw = w * 0.105, phh = h * 0.24;
      g.fillStyle = dark ? '#263d46' : '#d9bd99';
      rr(g, px - 8, py - 8, pw + 16, phh + 16, 8); g.fill();
      const art = g.createLinearGradient(px, py, px + pw, py + phh);
      if (dark) { art.addColorStop(0, '#30474f'); art.addColorStop(1, '#1a2b33'); }
      else { art.addColorStop(0, '#e8ddc8'); art.addColorStop(1, '#c9bda8'); }
      g.fillStyle = art;
      rr(g, px, py, pw, phh, 4); g.fill();
      // 画里一只很抽象的猫
      g.fillStyle = dark ? 'rgba(200,180,150,0.5)' : 'rgba(120,96,72,0.55)';
      g.beginPath();
      g.ellipse(px + pw * 0.5, py + phh * 0.63, pw * 0.2, phh * 0.16, 0, 0, TAU);
      g.fill();
      g.beginPath();
      g.arc(px + pw * 0.5, py + phh * 0.4, pw * 0.13, 0, TAU);
      g.fill();
      g.beginPath();
      g.moveTo(px + pw * 0.4, py + phh * 0.28); g.lineTo(px + pw * 0.37, py + phh * 0.16); g.lineTo(px + pw * 0.47, py + phh * 0.23);
      g.moveTo(px + pw * 0.6, py + phh * 0.28); g.lineTo(px + pw * 0.63, py + phh * 0.16); g.lineTo(px + pw * 0.53, py + phh * 0.23);
      g.fill();

      // 吊灯
      const lx = w * 0.57, ly = h * 0.07;
      g.strokeStyle = dark ? '#5d6a70' : '#a58a6a';
      g.lineWidth = 2;
      g.beginPath(); g.moveTo(lx, 0); g.lineTo(lx, ly); g.stroke();
      g.fillStyle = dark ? '#3d514f' : '#d6b57e';
      g.beginPath();
      g.moveTo(lx - w * 0.035, ly + h * 0.065);
      g.quadraticCurveTo(lx, ly + h * 0.01, lx + w * 0.035, ly + h * 0.065);
      g.closePath();
      g.fill();
      g.fillStyle = dark ? '#f0c987' : '#f5dfae';
      g.beginPath(); g.ellipse(lx, ly + h * 0.068, w * 0.033, h * 0.008, 0, 0, TAU); g.fill();

      // 地板
      const fl = g.createLinearGradient(0, floorY, 0, h);
      if (dark) { fl.addColorStop(0, '#3a2c23'); fl.addColorStop(1, '#241a15'); }
      else { fl.addColorStop(0, '#d8b58f'); fl.addColorStop(0.5, '#cba37c'); fl.addColorStop(1, '#b88a63'); }
      g.fillStyle = fl;
      g.fillRect(0, floorY, w, h - floorY);
      g.strokeStyle = dark ? 'rgba(0,0,0,0.22)' : 'rgba(120,76,42,0.18)';
      g.lineWidth = 1.5;
      for (let i = 1; i < 8; i++) {
        const y = floorY + (h - floorY) * (i / 8);
        g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
      }
      for (let i = 0; i < 24; i++) {
        const x = (i * w / 24 + (i % 2) * w / 48) % w;
        const y0 = floorY + (i % 7) * (h - floorY) / 8;
        g.beginPath(); g.moveTo(x, y0); g.lineTo(x, Math.min(h, y0 + (h - floorY) / 8)); g.stroke();
      }
      // 踢脚线
      g.fillStyle = dark ? '#0c141a' : '#b98f68';
      g.fillRect(0, floorY - 8, w, 8);

      // 地毯
      const rgx = w * 0.15, rgy = floorY - 8, rgw = w * 0.7, rgh = h * 0.17;
      const rug = g.createLinearGradient(rgx, rgy, rgx, rgy + rgh);
      if (dark) { rug.addColorStop(0, '#6f5140'); rug.addColorStop(1, '#4d372c'); }
      else { rug.addColorStop(0, '#efdcc0'); rug.addColorStop(0.6, '#e6cfb0'); rug.addColorStop(1, '#d9b996'); }
      g.fillStyle = rug;
      g.beginPath(); g.ellipse(w * 0.5, rgy + rgh * 0.6, rgw * 0.5, rgh * 0.62, 0, 0, TAU); g.fill();
      g.strokeStyle = dark ? 'rgba(190,150,110,0.3)' : 'rgba(176,110,74,0.35)';
      g.lineWidth = 3;
      g.beginPath(); g.ellipse(w * 0.5, rgy + rgh * 0.6, rgw * 0.43, rgh * 0.5, 0, 0, TAU); g.stroke();
      // 流苏
      g.strokeStyle = dark ? 'rgba(190,160,120,0.25)' : 'rgba(160,120,80,0.32)';
      g.lineWidth = 2;
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * TAU;
        const x = w * 0.5 + Math.cos(a) * rgw * 0.5;
        const y = rgy + rgh * 0.6 + Math.sin(a) * rgh * 0.62;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 7, y + Math.sin(a) * 5); g.stroke();
      }

      // 沙发（右侧）
      const sx = w * 0.63, sy = floorY - h * 0.29, sw = w * 0.31, sh = h * 0.29;
      // 影子
      g.fillStyle = dark ? 'rgba(0,0,0,0.35)' : 'rgba(80,50,30,0.18)';
      g.beginPath(); g.ellipse(sx + sw * 0.5, floorY - 4, sw * 0.55, 14, 0, 0, TAU); g.fill();
      // 靠背
      const sofa = g.createLinearGradient(sx, sy, sx + sw, sy + sh);
      if (dark) { sofa.addColorStop(0, '#6b463a'); sofa.addColorStop(1, '#4a2f28'); }
      else { sofa.addColorStop(0, '#d08a6a'); sofa.addColorStop(1, '#b96a4f'); }
      g.fillStyle = sofa;
      rr(g, sx + sw * 0.08, sy + sh * 0.1, sw * 0.84, sh * 0.62, sh * 0.18); g.fill();
      // 坐垫
      g.fillStyle = dark ? '#7b5344' : '#d99a78';
      rr(g, sx + sw * 0.05, sy + sh * 0.55, sw * 0.9, sh * 0.3, sh * 0.12); g.fill();
      // 扶手
      g.fillStyle = dark ? '#5e3c33' : '#c07958';
      rr(g, sx, sy + sh * 0.42, sw * 0.14, sh * 0.5, sh * 0.1); g.fill();
      rr(g, sx + sw * 0.86, sy + sh * 0.42, sw * 0.14, sh * 0.5, sh * 0.1); g.fill();
      // 抱枕
      g.fillStyle = dark ? 'rgba(190,160,130,0.4)' : 'rgba(248,232,208,0.85)';
      g.save(); g.translate(sx + sw * 0.74, sy + sh * 0.35); g.rotate(-0.18);
      rr(g, -w * 0.035, -h * 0.035, w * 0.07, h * 0.07, 12); g.fill();
      g.restore();
      // 腿
      g.strokeStyle = dark ? '#3a2822' : '#8b5a3c';
      g.lineWidth = 5;
      for (const k of [0.16, 0.82]) {
        g.beginPath(); g.moveTo(sx + sw * k, floorY - 6); g.lineTo(sx + sw * k, floorY + 8); g.stroke();
      }

      // 植物
      const plx = w * 0.4, ply = floorY;
      g.fillStyle = dark ? '#3f4a3d' : '#c98a5e';
      g.beginPath();
      g.moveTo(plx - w * 0.028, ply - h * 0.075);
      g.lineTo(plx + w * 0.028, ply - h * 0.075);
      g.lineTo(plx + w * 0.02, ply);
      g.lineTo(plx - w * 0.02, ply);
      g.closePath(); g.fill();
      g.strokeStyle = dark ? 'rgba(90,130,100,0.7)' : 'rgba(110,140,96,0.8)';
      g.lineWidth = 2.5;
      for (let i = 0; i < 8; i++) {
        const a = -Math.PI / 2 + (i - 3.5) * 0.28;
        const len = h * (0.1 + (i % 3) * 0.035);
        const ex = plx + Math.cos(a) * len, ey = ply - h * 0.075 + Math.sin(a) * len;
        g.beginPath(); g.moveTo(plx, ply - h * 0.075); g.quadraticCurveTo(plx + Math.cos(a) * len * 0.5, ply - h * 0.075 + Math.sin(a) * len * 0.45, ex, ey); g.stroke();
        g.fillStyle = dark ? 'rgba(80,118,90,0.55)' : 'rgba(126,154,108,0.75)';
        g.beginPath(); g.ellipse(ex, ey, 17, 8, a, 0, TAU); g.fill();
      }

      // 地毯上的小玩具
      g.fillStyle = dark ? 'rgba(190,150,110,0.3)' : 'rgba(190,110,80,0.45)';
      g.beginPath(); g.ellipse(w * 0.72, floorY + h * 0.12, 14, 7, 0.2, 0, TAU); g.fill();
      g.strokeStyle = dark ? 'rgba(190,150,110,0.25)' : 'rgba(160,90,60,0.35)';
      g.lineWidth = 2; g.beginPath(); g.moveTo(w * 0.72 + 12, floorY + h * 0.12); g.quadraticCurveTo(w * 0.75, floorY + h * 0.09, w * 0.76, floorY + h * 0.13); g.stroke();

      // 画框/装饰阴影
      g.fillStyle = dark ? 'rgba(0,0,0,0.18)' : 'rgba(120,80,50,0.08)';
      g.fillRect(0, floorY - 3, w, 3);

      this.roomBg = c;
    }

    /* ---------- 输入 ---------- */
    hitCat(x, y) {
      const L = this.catLayout();
      // 走到茶几后面时，只有露在桌面上方的头/胸口可以摸
      if (this.catId === 'ahui' && this.tableWorld && L.inTable && y > this.tableWorld.y + 8) return false;
      if (this.catId === 'xiaoju') {
        return Math.abs(x - L.x) < L.sw * 0.36 && y > L.floor - L.sh * 0.86 && y < L.floor + 12;
      }
      if (this.cat.state === 'belly') {
        return Math.abs(x - L.x) < this.bellyW * L.scale * 0.42 && y > L.floor - this.bellyH * L.scale * 0.8 && y < L.floor + 12;
      }
      return Math.abs(x - L.x) < L.sw * 0.36 && y > L.floor - L.sh * 0.9 && y < L.floor + 12;
    }

    pointerDown(x, y, isTouch) {
      this.pointer.x = x; this.pointer.y = y; this.pointer.t = performance.now();
      if (this.hitCat(x, y)) {
        this.startPet(x, y);
        return 'cat';
      }
      this.goToScreen(x);
      return 'floor';
    }

    pointerMove(x, y, down, isTouch, now) {
      const p = this.pointer;
      const dx = x - p.x, dy = y - p.y;
      const dist = Math.hypot(dx, dy);
      const dt = Math.max(0.008, Math.min(0.08, (now - p.t) / 1000 || 0.016));
      p.px = p.x; p.py = p.y; p.x = x; p.y = y; p.t = now;
      p.inside = x >= 0 && y >= 0 && x <= this.w && y <= this.h;
      this.hover = this.hitCat(x, y);
      this.glow = this.hover ? 1 : 0;
      if (!this.petting || dist < 0.5) return;
      this.handX += (x - this.handX) * 0.45;
      this.handY += (y - this.handY) * 0.45;
      this.pet(x, y, dist / dt, dt);
    }

    pointerUp() {
      this.petting = false;
      this.lastPetEnd = this.time;
      if (this.handEl) this.handEl.style.cursor = '';
    }

    tap(x, y) {
      if (this.hitCat(x, y)) {
        this.tapCat();
      } else {
        this.goToScreen(x);
      }
    }

    tapAtCat() {
      const L = this.catLayout();
      this.tap(L.x, L.floor - L.sh * 0.5);
    }

    tapCat() {
      if (this.refuse > 0) return;
      this.bliss = clamp(this.bliss + 0.05, 0, 1);
      this.bond += 0.7;
      const L = this.catLayout();
      this.burst('heart', L.x, L.floor - L.sh * 0.55, 2);
      this.burst('sparkle', L.x, L.floor - L.sh * 0.6, 3);
      this.say('tap', true);
      this.emit('meow', 0.95);
      if (this.cat.state === 'belly') this.say('belly', true);
    }

    goToScreen(screenX) {
      this.goTo(screenX + this.camX);
    }

    goTo(x) {
      if (!this.profile.walk) {
        this.say('stay', true);
        return;
      }
      if (this.cat.state === 'belly') this.getUp();
      const tx = clamp(x, this.minX, this.maxX);
      this.cat.target = tx;
      this.cat.dir = tx < this.cat.x ? -1 : 1;
      this.cat.state = 'run';
      this.cat.idleT = 0;
      this.jumpPlan = this.planJump(tx);
      this.playFor('run');
    }

    planJump(to) {
      const t = this.tableWorld;
      if (!t) return null;
      const left = t.x, right = t.x + t.w;
      const from = this.cat.x;
      let dir = 0;
      if (from > right && to < left) dir = -1;
      else if (from < left && to > right) dir = 1;
      if (!dir) return null;
      return { dir, near: dir < 0 ? right : left, far: dir < 0 ? left : right };
    }

    startPet(x, y) {
      this.petting = true;
      this.handX = x; this.handY = y;
      if (this.handEl) this.handEl.style.cursor = 'none';
      this.petTime = 0;
      this.lastPet = this.time;
      this.cat.idleT = 0;
      if (this.catId === 'xiaoju') {
        this.cat.state = 'pet';
        this.cat.target = this.cat.x;
        this.playFor(this.pose);
        this.say('pet', true);
      } else if (this.cat.state !== 'belly') {
        this.cat.state = 'pet';
        this.cat.target = this.cat.x;
        this.playFor('idle');
        this.say('pet', true);
      } else {
        this.say('belly', true);
      }
      this.purrRaw = Math.min(1, this.purrRaw + 0.25);
      if (this.time - (this.lastVoice || -99) > 1.2) {
        this.lastVoice = this.time;
        this.emit('voice', this.catId === 'xiaoju' ? 'trill' : 'meow');
      }
    }

    pet(x, y, speed, dt) {
      if (this.refuse > 0) return;
      const sp = clamp(speed, 0, 2200);
      const ideal = 1 - clamp(Math.abs(sp - 460) / 700, 0, 1);
      const quality = 0.3 + 0.7 * ideal;
      const rough = sp > 1200 ? 0.45 : 1;
      const power = quality * rough;
      const belly = this.cat.state === 'belly';
      this.bliss = clamp(this.bliss + (belly ? 0.34 : 0.28) * power * dt, 0, 1);
      this.bond += (belly ? 4.2 : 3.0) * power * dt;
      this.petTime = (this.petTime || 0) + dt;
      this.lastPet = this.time;
      this.purrRaw = clamp(this.purrRaw + (0.9 + (belly ? 0.5 : 0)) * dt, 0, 1);
      if (sp > 1100) this.over = clamp(this.over + 0.7 * dt, 0, 1);
      if (this.over > 0.9 && this.petTime > 0.8) this.overloaded();
      this.heartCd -= dt;
      if (this.heartCd <= 0) {
        this.heartCd = belly ? 0.22 : 0.34;
        this.burst('heart', x + rand(-18, 18), y - 8, 1);
      }
      if (this.time - (this.lastTouch || 0) > 0.1) {
        this.lastTouch = this.time;
        this.touches.push({ x, y, life: 0, max: 0.55, size: rand(8, 15) });
        if (this.touches.length > 12) this.touches.shift();
      }
      if (this.catId === 'xiaoju') {
        if (this.petTime > 2.4 && this.pose === 'sit') this.setPose('lie', true);
        else if (this.petTime > 4.8 && this.pose === 'lie') this.setPose('groom', true);
      } else if (!belly && this.bliss > 0.82 && this.petTime > 1.3) {
        this.flop();
      }
      if (this.bliss > 0.35 && Math.random() < dt * 0.9) this.say(belly ? 'belly' : 'pet');
      if (this.bliss > 0.55 && this.time - (this.lastVoice || -99) > 5.5 && Math.random() < dt * 0.08) {
        this.lastVoice = this.time;
        this.emit('voice', 'trill');
      }
    }

    overloaded() {
      if (this.refuse > 0) return;
      this.refuse = 1.5;
      this.over = 1;
      this.shake = 0.8;
      this.petTime = 0;
      this.bliss = Math.max(0, this.bliss - 0.2);
      this.purrRaw = 0;
      this.say('over', true);
      this.emit('meow', 1.12);
      this.emit('haptic', 24);
      if (this.cat.state === 'pet') {
        this.cat.state = this.catId === 'xiaoju' ? this.pose : 'idle';
        this.playFor(this.cat.state);
      }
    }

    flop() {
      if (this.catId !== 'ahui') return;
      if (this.cat.state === 'belly') return;
      this.cat.state = 'belly';
      this.cat.bellyT = 0;
      this.pauseVideos();
      this.purr = 1;
      this.say('belly', true);
      this.emit('trill');
      this.emit('pose', { catId: 'ahui', pose: 'belly', label: '翻肚皮' });
      const L = this.catLayout();
      this.burst('heart', L.x, L.floor - this.bellyH * L.scale * 0.45, 6);
    }

    getUp() {
      if (this.catId !== 'ahui') return;
      if (this.cat.state !== 'belly') return;
      this.petTime = 0;
      this.cat.state = 'idle';
      this.cat.idleT = 0;
      this.playFor('idle');
      this.say('up', true);
      this.emit('pose', { catId: 'ahui', pose: 'idle', label: '站好' });
    }

    feed() {
      if (this.treat || this.feedCd > 0 || this.refuse > 0) return false;
      const dir = Math.random() < 0.5 ? -1 : 1;
      let tx;
      if (this.catId === 'xiaoju' || this.profile.photoImg) {
        tx = clamp(this.cat.x + dir * Math.max(60, this.worldW * 0.06), this.minX, this.maxX);
      } else {
        tx = clamp(this.cat.x + dir * rand(this.worldW * 0.18, this.worldW * 0.3), this.minX, this.maxX);
      }
      this.treat = { x: tx, y: this.floorY - 12, t: 0 };
      this.feedCd = 3.2;
      if (this.catId === 'ahui') this.goTo(tx);
      this.say('food', true);
      this.emit('trill');
      return true;
    }

    startAuto() {
      if (this.auto) return;
      this.auto = { t: 0, dur: 3.8 };
      const L0 = this.catLayout();
      this.autoPoint = { x: L0.x, y: L0.floor - L0.sh * 0.7 };
      this.handX = this.autoPoint.x;
      this.handY = this.autoPoint.y;
      if (this.catId === 'xiaoju') {
        this.cat.state = 'pet';
        this.cat.target = this.cat.x;
        this.playFor(this.pose);
      } else if (this.cat.state !== 'belly') {
        this.cat.state = 'pet';
        this.cat.target = this.cat.x;
        this.playFor('idle');
      }
      this.say('auto', true);
    }

    stopAuto() {
      this.auto = null;
      this.autoPoint = null;
      this.petting = false;
      if (this.handEl) this.handEl.style.cursor = '';
      this.petTime = 0;
      if (this.cat.state === 'pet') {
        this.cat.state = this.catId === 'xiaoju' ? this.pose : 'idle';
        this.cat.idleT = 0;
        this.playFor(this.cat.state);
      }
    }

    switchCat(id) {
      if (!this.profiles[id] || this.catId === id) return false;
      this.catId = id;
      this.profile = this.profiles[id];
      this.pauseVideos();
      this.petting = false;
      this.handA = 0;
      if (this.handEl) this.handEl.style.cursor = '';
      this.auto = null;
      this.autoPoint = null;
      this.treat = null;
      this.petTime = 0;
      this.over = 0;
      this.refuse = 0;
      this.shake = 0;
      this.bliss = Math.max(0, this.bliss * 0.4);
      this.pose = id === 'xiaoju' ? 'sit' : 'idle';
      const nx = this.worldW * 0.62;
      this.cat.x = clamp(nx, this.minX, this.maxX);
      this.cat.target = this.cat.x;
      this.cat.dir = -1;
      this.cat.state = this.profile.defaultState;
      this.cat.idleT = 0;
      this.camX = clamp(this.cat.x - this.w * 0.70, 0, this.worldW - this.w);
      this.playFor(this.cat.state);
      this.emit('switch', this.profile);
      return true;
    }

    setPose(pose, silent) {
      if (this.catId === 'ahui') {
        if (pose === 'belly') this.flop();
        else if (this.cat.state === 'belly') this.getUp();
        return;
      }
      if (!this.profile.poses.includes(pose)) return;
      this.pose = pose;
      this.cat.state = pose;
      this.cat.idleT = 0;
      this.petTime = 0;
      this.playFor(pose);
      if (!silent) {
        this.emit('pose', { catId: this.catId, pose, label: this.profile.poseNames[pose] });
        this.say('pose:' + pose, true);
      }
    }

    nextPose(silent) {
      if (this.catId === 'ahui') {
        if (this.cat.state === 'belly') this.getUp();
        else this.flop();
        return this.cat.state;
      }
      const arr = this.profile.poses;
      const i = arr.indexOf(this.pose);
      const next = arr[(i + 1) % arr.length];
      this.setPose(next, silent);
      return next;
    }

    /* ---------- 视频 ---------- */
    playFor(state) {
      if (!this.alpha) return;
      if (state === 'belly') {
        this.pauseVideos();
        return;
      }
      if (this.profile.videoEl) {
        if (state === 'photo') { this.pauseVideos(); this.activeVideo = null; return; }
        const vv = this.profile.videoEl;
        for (const other of this.allVideos()) if (other && other !== vv) other.pause();
        if (vv.paused) vv.play().catch(() => {});
        vv.playbackRate = state === 'run' || state === 'jump' ? 1.45 : 1;
        this.activeVideo = vv;
        return;
      }
      if (this.profile.photoImg) { this.pauseVideos(); this.activeVideo = null; return; }
      let v = null;
      const moving = state === 'run' || state === 'jump' || state === 'walk';
      if (this.catId === 'ahui') {
        v = moving ? this.videos.ahui.walk : this.videos.ahui.idle;
      } else {
        const st = state === 'pet' ? this.pose : (moving ? 'run' : state);
        v = this.videos.xiaoju[st];
      }
      for (const vv of this.allVideos()) if (vv && vv !== v) vv.pause();
      if (v && v.paused) v.play().catch(() => {});
      if (v) v.playbackRate = Math.min(2, moving ? (this.catId === 'ahui' ? 1.7 : 1.25) : 1);
      this.activeVideo = v;
    }

    pauseVideos() {
      for (const v of this.allVideos()) if (v) v.pause();
    }

    /* ---------- 文本/粒子 ---------- */
    emit(type, payload) { this.onEvent({ type, payload }); }

    burst(kind, x, y, n) {
      if (this.reduceMotion && kind !== 'heart') n = Math.min(n, 2);
      for (let i = 0; i < n; i++) {
        const a = rand(0, TAU), sp = rand(14, 46);
        this[kind === 'heart' ? 'hearts' : 'sparkles'].push({
          kind, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (kind === 'heart' ? 30 : 12),
          life: 0, max: kind === 'heart' ? 1.8 : 0.9, size: kind === 'heart' ? rand(8, 15) : rand(2, 4.4), hue: Math.random()
        });
      }
    }

    say(kind, force) {
      if (!force && this.time - (this.lastSay || -99) < 4.5) return;
      const lines = {
        idle: ['…（在房间里巡视）', '喵', '窗边好像有鸟', '（尾巴晃了晃）', '这个角落不错'],
        pet: ['呼噜呼噜…', '再摸摸', '嗯…就是这里', '（尾巴尖轻轻晃了晃）', '手不要停'],
        belly: ['翻肚皮了', '肚皮…', '（四脚朝天）', '这里也可以摸'],
        over: ['喵！够了哦', '（甩了甩头）', '太快啦，轻一点'],
        tap: ['喵～', '（看了你一眼）', '嗯？'],
        food: ['小鱼干？', '（耳朵动了动）', '（盯着看）'],
        eat: ['啊呜', '（咔嚓）', '好吃…'],
        level: ['我开始喜欢你啦', '可以再靠近一点', '你身上有我的味道了'],
        auto: ['呼噜…', '（主动把头凑过去）'],
        up: ['（翻身站起来）', '喵'],
        call: ['（走过来）', '喵？'],
        stay: this.profile.photoImg ? ['今天只想待着', '（把头转开）', '这里就很好'] : ['小橘喜欢待在这里', '（尾巴拍了拍地板）', '这里舒服'],
        'pose:sit': ['坐好了', '（端端正正）'],
        'pose:lie': ['趴下了', '（把爪子收好）'],
        'pose:groom': ['舔舔爪子', '（认真地洗脸）']
      };
      const pool = lines[kind] || lines.idle;
      let text = pool[Math.floor(Math.random() * pool.length)];
      if (text === this.lastWord) text = pool[(pool.indexOf(text) + 1) % pool.length];
      this.lastSay = this.time;
      this.lastWord = text;
      this.emit('say', text);
    }

    /* ---------- 更新 ---------- */
    update(dt) {
      this.time += dt;
      const t = this.time;
      this.feedCd = Math.max(0, this.feedCd - dt);
      this.glow = Math.max(0, this.glow - dt * 2.2);
      if (this.pointer.speed) this.pointer.speed *= Math.pow(0.02, dt);

      const recently = t - this.lastPet < 1.1 && this.refuse <= 0;
      const target = recently ? clamp(0.3 + this.bliss * 0.9, 0, 1) * (1 - this.over) : 0;
      this.purr += (clamp(target, 0, 1) - this.purr) * Math.min(1, dt * 3);
      this.purrRaw = Math.max(0, this.purrRaw - dt * 0.8);
      if (t - this.lastPet > 1.8) this.bliss = Math.max(0, this.bliss - dt * 0.045);
      this.over = Math.max(0, this.over - dt * (this.refuse > 0 ? 0.45 : 0.16));
      this.refuse = Math.max(0, this.refuse - dt);
      this.shake = Math.max(0, this.shake - dt * 1.6);
      if (!this.petting && this.refuse === 0 && this.over < 0.2) this.petTime = Math.max(0, (this.petTime || 0) - dt * 1.5);

      const c = this.cat;
      // 真实的手：抚摸/自动摸时出现在指针处
      const handTargetA = this.petting ? 1 : 0;
      this.handA += (handTargetA - this.handA) * Math.min(1, dt * (this.petting ? 12 : 7));
      let hx = null, hy = null;
      if (this.petting) {
        if (this.auto && this.autoPoint) { hx = this.autoPoint.x; hy = this.autoPoint.y; }
        else { hx = this.pointer.x; hy = this.pointer.y; }
      }
      if (hx !== null) {
        this.handX += (hx - this.handX) * Math.min(1, dt * 16);
        this.handY += (hy - this.handY) * Math.min(1, dt * 16);
      }
      const lightTarget = this.roomLight ? 0 : 1;
      this.lightMix += (lightTarget - this.lightMix) * Math.min(1, dt * 4.2);
      const camTarget = clamp(c.x - this.w * 0.70, 0, this.worldW - this.w);
      this.camX += (camTarget - this.camX) * Math.min(1, dt * 5);
      if (c.state === 'belly') {
        c.bellyT += dt;
        if (c.bellyT > 9 && !this.petting) this.getUp();
      }
      if (c.state === 'run') {
        const plan = this.jumpPlan;
        const dest = plan ? plan.near : c.target;
        const d = dest - c.x;
        if (Math.abs(d) < 8) {
          if (plan) {
            this.jumpFrom = c.x;
            this.jumpTo = plan.far;
            this.jumpT = 0;
            this.jumpPlan = null;
            c.state = 'jump';
            this.playFor('jump');
          } else {
            c.x = c.target;
            this.arrive();
          }
        } else {
          c.x += Math.sign(d) * this.runSpeed * dt;
          c.x = clamp(c.x, this.minX, this.maxX);
          c.dir = d < 0 ? -1 : 1;
        }
      } else if (c.state === 'jump') {
        this.jumpT += dt;
        const p = Math.min(1, this.jumpT / 0.72);
        c.x = this.jumpFrom + (this.jumpTo - this.jumpFrom) * p;
        c.x = clamp(c.x, this.minX, this.maxX);
        this.jumpOffset = -Math.sin(Math.PI * p) * this.h * 0.2;
        this.jumpScale = 1 + 0.05 * Math.sin(Math.PI * p);
        if (p >= 1) {
          c.x = this.jumpTo;
          this.jumpOffset = 0;
          this.jumpScale = 1;
          c.state = 'run';
          this.playFor('run');
        }
      } else if (c.state === 'idle') {
        c.idleT += dt;
        if (this.profile.walk && !this.petting && !this.auto && !this.treat && c.idleT > rand(6, 11)) {
          const tx = clamp(c.x + rand(-0.35, 0.35) * this.w, this.minX, this.maxX);
          if (Math.abs(tx - c.x) > this.w * 0.12) {
            this.goTo(tx);
            if (Math.random() < 0.5) this.say('call');
          } else {
            c.idleT = 0;
          }
        }
      } else if (c.state === 'pet') {
        if (!this.petting && t - this.lastPetEnd > 2.6) {
          c.state = this.catId === 'xiaoju' ? this.pose : 'idle';
          c.idleT = 0;
          this.playFor(c.state);
        }
      } else if (this.catId === 'xiaoju' && (c.state === 'sit' || c.state === 'lie' || c.state === 'groom')) {
        c.idleT += dt;
        if (!this.petting && !this.auto && !this.treat && c.idleT > 12) {
          this.nextPose(true);
          c.idleT = 0;
        }
      }

      // 自动摸
      if (this.auto) {
        this.auto.t += dt;
        if (this.auto.t > this.auto.dur) {
          this.stopAuto();
        } else {
          const isX = this.catId === 'xiaoju';
          const belly = !isX && c.state === 'belly';
          const L = this.catLayout();
          const hx = isX ? L.x + rand(-38, 38) : L.x + (belly ? rand(-70, 70) : (c.dir < 0 ? -L.sw * 0.16 : L.sw * 0.16));
          const hy = L.floor - (isX ? L.sh * 0.52 : (belly ? this.bellyH * L.scale * 0.4 : L.sh * 0.7));
          this.autoPoint = { x: hx, y: hy };
          this.pet(hx, hy, 480, dt);
          this.petting = true;
        }
      }

      // 小鱼干
      if (this.treat) {
        this.treat.t += dt;
        if (this.catId === 'xiaoju' || this.profile.photoImg) {
          if (this.treat.t > 0.75) this.eatTreat();
        } else {
          if (!this.petting && c.state !== 'walk' && Math.abs(c.x - this.treat.x) > 24) {
            this.goTo(this.treat.x);
          }
          if (this.treat.t > 0.75 && Math.abs(c.x - this.treat.x) < 24 && c.state !== 'walk') this.eatTreat();
        }
      }

      // 粒子
      for (const list of [this.hearts, this.sparkles]) {
        for (let i = list.length - 1; i >= 0; i--) {
          const p = list[i];
          p.life += dt;
          if (p.life > p.max) { list.splice(i, 1); continue; }
          p.x += p.vx * dt; p.y += p.vy * dt;
          p.vy += (p.kind === 'heart' ? -8 : 22) * dt;
          p.vx *= Math.pow(0.6, dt);
        }
      }
      for (let i = this.touches.length - 1; i >= 0; i--) {
        this.touches[i].life += dt;
        if (this.touches[i].life > this.touches[i].max) this.touches.splice(i, 1);
      }

      // 呼噜波纹
      this.ringCd -= dt;
      if (this.purr > 0.2 && this.ringCd <= 0) {
        this.ringCd = 1.15;
        const L = this.catLayout();
        this.rings.push({ x: L.x, y: L.floor - (c.state === 'belly' ? this.bellyH * L.scale * 0.35 : L.sh * 0.5), life: 0, max: 2.1 });
        if (this.rings.length > 4) this.rings.shift();
      }
      for (let i = this.rings.length - 1; i >= 0; i--) {
        this.rings[i].life += dt;
        if (this.rings[i].life > this.rings[i].max) this.rings.splice(i, 1);
      }

      // 等级
      let idx = 0;
      for (let i = 0; i < LEVELS.length; i++) if (this.bond >= LEVELS[i].at) idx = i;
      if (idx > this.levelIndex) {
        this.levelIndex = idx;
        this.emit('level', LEVELS[idx]);
        this.say('level', true);
        const L = this.catLayout();
        this.burst('heart', L.x, L.floor - L.sh * 0.5, 8);
        this.burst('sparkle', L.x, L.floor - L.sh * 0.6, 12);
      }

      // 视频状态
      if (this.catId === 'ahui') {
        if (c.state === 'run' || c.state === 'jump') this.playFor(c.state);
        else if (c.state === 'belly') this.pauseVideos();
        else if (!this.activeVideo || this.activeVideo !== this.videos.ahui.idle) this.playFor('idle');
      } else {
        const st = c.state === 'pet' ? this.pose : c.state;
        if (!this.activeVideo || this.activeVideo !== this.videos.xiaoju[st]) this.playFor(st);
      }
    }

    arrive() {
      const c = this.cat;
      this.jumpPlan = null;
      this.jumpOffset = 0;
      this.jumpScale = 1;
      if (this.catId === 'xiaoju') {
        this.pose = 'sit';
        c.state = 'sit';
      } else {
        c.state = 'idle';
      }
      c.idleT = 0;
      this.playFor(c.state);
      if (this.treat && Math.abs(c.x - this.treat.x) < 24) this.eatTreat();
    }

    eatTreat() {
      if (!this.treat) return;
      this.treat = null;
      this.bond += 6;
      this.bliss = clamp(this.bliss + 0.16, 0, 1);
      const L = this.catLayout();
      this.burst('heart', L.x, L.floor - L.sh * 0.5, 4);
      this.say('eat', true);
      this.emit('crunch');
      if (this.cat.state !== 'belly') {
        this.cat.state = this.catId === 'xiaoju' ? this.pose : 'idle';
        this.cat.idleT = 0;
        this.playFor(this.cat.state);
      }
    }

    /* ---------- 绘制 ---------- */
    catLayout() {
      const c = this.cat;
      const t = this.tableWorld;
      const jumping = c.state === 'jump';
      const inTable = !jumping && !!(t &&
        c.x > t.x - this.spriteW * 0.15 && c.x < t.x + t.w + this.spriteW * 0.15);
      const scale = jumping ? this.jumpScale : 1;
      const sh = this.spriteH * scale;
      const sw = this.spriteW * scale;
      const floor = this.floorY;
      const x = c.x - this.camX;
      const y = floor - sh + 8 / 557 * sh + (jumping ? this.jumpOffset : 0);
      return { d: inTable ? 1 : 0, inTable, jumping, scale, sh, sw, floor, x, y };
    }

    catScreenX() {
      return this.cat.x - this.camX;
    }

    draw(ctx) {
      const { w, h, dpr } = this;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!this.ready || !this.roomBg) return;
      if (ctx.canvas !== this.handEl) this.handEl = ctx.canvas;
      ctx.drawImage(this.roomBg, this.camX * dpr, 0, w * dpr, h * dpr, 0, 0, w, h);
      this.drawDynamic(ctx);
      const L = this.catLayout();
      this.drawShadow(ctx, L);
      this.drawCat(ctx, L);
      this.drawTable(ctx, L);
      this.drawEffects(ctx);
      this.drawTreat(ctx);
      this.drawGlow(ctx);
      if (this.lightMix > 0.005) {
        ctx.save();
        ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = 'rgba(62,72,96,' + (0.78 * this.lightMix).toFixed(4) + ')';
        ctx.fillRect(0, 0, w, h);
        ctx.globalCompositeOperation = 'source-over';
        const vg = ctx.createRadialGradient(w * 0.5, h * 0.46, h * 0.22, w * 0.5, h * 0.5, h * 0.8);
        vg.addColorStop(0, 'rgba(4,6,12,0)');
        vg.addColorStop(1, 'rgba(4,6,12,' + (0.55 * this.lightMix).toFixed(4) + ')');
        ctx.fillStyle = vg;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }
      this.drawHand(ctx);
    }

    drawHand(ctx) {
      if (!this.handOpenImg || this.handA < 0.01) return;
      this.handEl = ctx.canvas;
      const L = this.catLayout();
      // 尾巴侧用“抓”的手，头/背用张开的手；跟着指针和拖动方向换姿势
      const tailX = L.x - this.cat.dir * L.sw * 0.36;
      const nearTail = this.petting && !this.auto && Math.abs(this.handX - tailX) < L.sw * 0.2;
      const grip = nearTail && this.handGripImg;
      const h = grip ? this.handGripImg : this.handOpenImg;
      const hw = Math.max(108, this.w * 0.098);
      const hh = hw * (h.height / h.width);
      const ax = 0.42, ay = 0.055;
      const vx = this.pointer.x - this.pointer.px;
      const strokeTilt = clamp(vx / 16, -1, 1) * 0.18;
      const sx = Math.sin(this.time * 8.5) * 5;
      const sy = Math.sin(this.time * 5.2) * 2;
      const baseX = this.handX - hw * ax + sx;
      const baseY = this.handY - hh * ay + sy;
      const cx = baseX + hw * ax;
      const cy = baseY + hh * ay;
      const angle = (grip ? -0.62 : -0.52) + strokeTilt + Math.sin(this.time * 3.4) * 0.02;
      ctx.save();
      ctx.globalAlpha = this.handA;
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.translate(-cx, -cy);
      ctx.shadowColor = 'rgba(26,16,9,0.35)';
      ctx.shadowBlur = 16;
      ctx.shadowOffsetX = 3;
      ctx.shadowOffsetY = 13;
      ctx.drawImage(h, baseX, baseY, hw, hh);
      ctx.restore();
    }

    drawTable(ctx, L) {
      if (!this.tableImg || !this.tableWorld || !L.inTable) return;
      const t = this.tableWorld;
      ctx.drawImage(this.tableImg, t.x - this.camX, t.y, t.w, t.h);
    }

    drawDynamic(ctx) {
      const { w, h } = this;
      const dark = this.theme === 'dark';

      // 灰尘
      for (const d of this.dust) {
        const x = d.x * w + Math.sin(this.time * 0.25 + d.ph) * 12;
        const y = d.y * h - ((this.time * d.sp * 60) % (h * 0.2));
        ctx.globalAlpha = d.a * (0.55 + 0.45 * Math.sin(this.time * 0.8 + d.ph));
        ctx.fillStyle = dark ? '#ffe2b0' : '#fff4d8';
        ctx.beginPath(); ctx.arc(x, y, d.r, 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;

    }

    drawShadow(ctx, L) {
      const c = this.cat;
      const belly = c.state === 'belly';
      const sw = belly ? this.bellyW * L.scale : L.sw;
      const cx = L.x;
      const cy = L.floor - 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, 0.18);
      const g = ctx.createRadialGradient(0, 0, 4, 0, 0, sw * 0.34);
      g.addColorStop(0, 'rgba(0,0,0,0.52)');
      g.addColorStop(0.55, 'rgba(0,0,0,0.26)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, sw * 0.34, 0, TAU); ctx.fill();
      ctx.restore();
    }

    drawCat(ctx, L) {
      const c = this.cat;
      const shakeX = this.shake > 0 ? Math.sin(this.time * 48) * 6 * this.shake : 0;
      const belly = c.state === 'belly';
      const lean = this.petting && !belly ? clamp((this.pointer.x - L.x) / 500, -1, 1) * 2.5 : 0;
      const flip = this.profile.baseFacesRight ? c.dir < 0 : c.dir > 0;
      ctx.save();
      if (this.theme === 'dark') {
        // 夜里的暖边光，同时把白天拍到的猫压暗，避免像一张发光的贴纸
        ctx.shadowColor = 'rgba(255,210,150,0.22)';
        ctx.shadowBlur = 18;
        ctx.filter = 'brightness(0.4) saturate(0.65) contrast(1.06)';
      }
      if (this.profile.videoEl) {
        const moving = c.state === 'run' || c.state === 'jump';
        const isPhoto = c.state === 'photo';
        if (isPhoto && this.profile.photoImg) {
          const seed = this.profile.seed || 0;
          const breathe = 1 + Math.sin(this.time * 1.6 + seed) * 0.005;
          const bob = Math.sin(this.time * 1.15 + seed) * 0.7;
          const ph = L.sh * breathe;
          const pw = L.sw * breathe;
          ctx.save();
          ctx.translate(L.x, 0);
          if (flip) ctx.scale(-1, 1);
          ctx.drawImage(this.profile.photoImg, -pw / 2, L.floor - ph + 8 / 557 * ph + bob, pw, ph);
          ctx.restore();
          ctx.restore();
          return;
        }
        const v = this.alpha && this.profile.videoEl.readyState >= 2 ? this.profile.videoEl : null;
        const img = v || this.profile.videoPosterImg;
        if (img) {
          const bob = moving ? Math.sin(this.time * 11 + seedOf(this.profile)) * 2 : 0;
          const ds = this.profile.drawScale || 1;
          const dw = L.sw * ds, dh = L.sh * ds;
          ctx.save();
          ctx.translate(L.x, 0);
          if (flip) ctx.scale(-1, 1);
          ctx.drawImage(img, -dw / 2, L.y + L.sh - dh + bob, dw, dh);
          ctx.restore();
        }
        ctx.restore();
        return;
      }
      if (this.profile.photoImg) {
        const seed = this.profile.seed || 0;
        const moving = c.state === 'run' || c.state === 'jump';
        const breathe = moving ? 1 : 1 + Math.sin(this.time * 1.6 + seed) * 0.005;
        const bob = moving ? Math.sin(this.time * 11 + seed) * 3 : Math.sin(this.time * 1.15 + seed) * 0.7;
        const lean = moving ? (c.dir < 0 ? -0.045 : 0.045) : 0;
        const ph = L.sh * breathe;
        const pw = L.sw * breathe;
        ctx.save();
        ctx.translate(L.x, L.floor);
        if (flip) ctx.scale(-1, 1);
        ctx.rotate(lean);
        ctx.drawImage(this.profile.photoImg, -pw / 2, L.y - L.floor + bob + 8 / 557 * ph, pw, ph);
        ctx.restore();
        ctx.restore();
        return;
      }
      if (this.catId === 'xiaoju') {
        const moving = c.state === 'run' || c.state === 'jump';
        const st = c.state === 'pet' ? this.pose : (moving ? 'run' : c.state);
        const v = this.alpha ? this.videos.xiaoju[st] : null;
        const poster = this.xiaojuPosters[st];
        const sh = L.sh, sw = L.sw;
        const x = L.x + lean + shakeX;
        const y = L.y;
        ctx.save();
        ctx.translate(x, 0);
        if (c.dir > 0) ctx.scale(-1, 1);
        if (v && v.readyState >= 2) ctx.drawImage(v, -sw / 2, y, sw, sh);
        else if (poster) ctx.drawImage(poster, -sw / 2, y, sw, sh);
        ctx.restore();
        ctx.restore();
        return;
      }
      if (belly) {
        if (!this.bellyImg) { ctx.restore(); return; }
        const bw = this.bellyW * L.scale, bh = this.bellyH * L.scale;
        const x = L.x + shakeX;
        const y = L.floor - bh * (1 - 40 / 667);
        ctx.save();
        ctx.translate(x, 0);
        if (c.dir > 0) ctx.scale(-1, 1);
        ctx.drawImage(this.bellyImg, -bw / 2, y, bw, bh);
        ctx.restore();
      } else {
        const sh = L.sh, sw = L.sw;
        const x = L.x + lean + shakeX;
        const y = L.y;
        const v = this.alpha ? ((c.state === 'run' || c.state === 'jump' || c.state === 'walk') ? this.videos.ahui.walk : this.videos.ahui.idle) : null;
        const useVideo = v && v.readyState >= 2;
        ctx.save();
        ctx.translate(x, 0);
        if (c.dir > 0) ctx.scale(-1, 1);
        if (useVideo) {
          ctx.drawImage(v, -sw / 2, y, sw, sh);
        } else if (this.poster) {
          ctx.drawImage(this.poster, -sw / 2, y, sw, sh);
        }
        ctx.restore();
      }
      ctx.restore();
    }

    drawEffects(ctx) {
      // 呼噜波纹
      for (const r of this.rings) {
        const k = r.life / r.max;
        ctx.strokeStyle = 'rgba(255,220,175,' + (0.16 * (1 - k) * this.purr) + ')';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(r.x, r.y, this.spriteW * (0.08 + k * 0.12), this.spriteH * (0.04 + k * 0.07), 0, 0, TAU);
        ctx.stroke();
      }
      // 触感
      for (const t of this.touches) {
        const k = t.life / t.max;
        ctx.strokeStyle = 'rgba(255,246,222,' + (0.22 * (1 - k)) + ')';
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(t.x, t.y, t.size * 0.8 + k * 22, 0, TAU); ctx.stroke();
        ctx.fillStyle = 'rgba(255,240,215,' + (0.06 * (1 - k)) + ')';
        ctx.beginPath(); ctx.arc(t.x, t.y, t.size * 0.7 + k * 16, 0, TAU); ctx.fill();
      }
      // 爱心
      for (const p of this.hearts) {
        const k = p.life / p.max;
        const a = k < 0.15 ? k / 0.15 : 1 - Math.max(0, (k - 0.6) / 0.4);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.sin(p.life * 3 + p.size) * 0.2);
        ctx.globalAlpha = Math.max(0, a);
        ctx.fillStyle = p.hue > 0.5 ? '#ee9c80' : '#e27b62';
        const ss = p.size * (1 + k * 0.25);
        ctx.beginPath();
        ctx.moveTo(0, ss * 0.32);
        ctx.bezierCurveTo(-ss * 0.9, -ss * 0.3, -ss * 0.55, -ss * 0.95, 0, -ss * 0.42);
        ctx.bezierCurveTo(ss * 0.55, -ss * 0.95, ss * 0.9, -ss * 0.3, 0, ss * 0.32);
        ctx.fill();
        ctx.restore();
      }
      // 星星
      for (const p of this.sparkles) {
        const k = p.life / p.max;
        ctx.save();
        ctx.globalAlpha = 1 - k;
        ctx.translate(p.x, p.y);
        ctx.rotate(k * 2 + p.hue * 6);
        ctx.fillStyle = '#f3d39a';
        const ss = p.size * (1 - k * 0.4);
        ctx.beginPath();
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * TAU;
          ctx.lineTo(Math.cos(a) * ss, Math.sin(a) * ss);
          ctx.lineTo(Math.cos(a + TAU / 8) * ss * 0.28, Math.sin(a + TAU / 8) * ss * 0.28);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }

    drawTreat(ctx) {
      if (!this.treat) return;
      const tr = this.treat;
      const fall = Math.max(0, 1 - tr.t / 0.75);
      const bob = Math.sin(this.time * 4) * 2 * (1 - fall);
      const x = tr.x - this.camX, y = tr.y - fall * this.h * 0.24 + bob;
      const s = this.h / 700;
      ctx.save();
      if (this.theme === 'dark') ctx.filter = 'brightness(0.58) saturate(0.8)';
      ctx.translate(x, y);
      ctx.scale(s, s);
      const g = ctx.createLinearGradient(0, -16, 0, 16);
      g.addColorStop(0, '#f3c987');
      g.addColorStop(0.6, '#dc9f5c');
      g.addColorStop(1, '#a86a32');
      ctx.fillStyle = g;
      ctx.strokeStyle = 'rgba(90,55,25,0.5)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(0, 0, 26, 14, 0, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(24, 0);
      ctx.quadraticCurveTo(36, -14, 44, -11);
      ctx.quadraticCurveTo(40, 0, 44, 11);
      ctx.quadraticCurveTo(36, 14, 24, 0);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#4a2c16';
      ctx.beginPath(); ctx.arc(-12, -3, 2.2, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(120,75,35,0.45)';
      ctx.lineWidth = 1.2;
      for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.arc(i * 8, 0, 5, -1.1, 1.1); ctx.stroke(); }
      ctx.restore();
    }

    drawGlow(ctx) {
      const pt = this.autoPoint || (this.hover ? this.pointer : null);
      if (!pt) return;
      const r = this.h * 0.1;
      const g = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, r);
      g.addColorStop(0, 'rgba(255,230,195,0.16)');
      g.addColorStop(0.55, 'rgba(255,230,195,0.05)');
      g.addColorStop(1, 'rgba(255,230,195,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, r, 0, TAU); ctx.fill();
    }

    setTheme(theme) {
      this.theme = theme;
      this.buildRoom();
    }

    setRoomLight(on) {
      this.roomLight = !!on;
      if (!this.roomLight) this.lightMix = Math.max(this.lightMix, 0.001);
    }
  }

  window.MAO = window.MAO || {};
  window.MAO.RoomCat = RoomCat;
  window.MAO.LEVELS = LEVELS;
})();
