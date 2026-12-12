/* 真猫小房间的页面逻辑：房间、猫、指针、按钮、亲密度、拍照。 */
(function () {
  'use strict';

  const MAO = window.MAO;
  const LEVELS = MAO.LEVELS;
  const $ = (id) => document.getElementById(id);
  const stage = $('stage');
  const canvas = $('scene');
  const ctx = canvas.getContext('2d', { alpha: false });
  const bubble = $('bubble');
  const toast = $('toast');
  const hint = $('hint');
  const hintText = $('hintText');
  const autoChip = $('autoChip');
  const bondFill = $('bondFill');
  const bondLevel = $('bondLevel');
  const bondTrack = $('bondTrack');
  const tagline = $('tagline');
  const moodText = $('moodText');
  const soundBtn = $('soundBtn');
  const themeBtn = $('themeBtn');
  const fullBtn = $('fullBtn');
  const feedBtn = $('feedBtn');
  const autoBtn = $('autoBtn');
  const poseBtn = $('poseBtn');
  const snapBtn = $('snapBtn');
  const catBadge = $('catBadge');
  const catBadgeText = $('catBadgeText');
  const catMenu = $('catMenu');
  const lightBtn = $('lightBtn');
  const catGrid = $('catGrid');
  const params = new URLSearchParams(location.search);

  function read(key, fallback) {
    try { const v = localStorage.getItem(key); return v == null ? fallback : v; } catch (e) { return fallback; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, String(value)); } catch (e) { /* ignore */ }
  }

  let theme = params.get('theme') || read('mao-room-theme', 'light');
  if (theme !== 'dark' && theme !== 'light') theme = 'light';
  let savedBond = Number(read('mao-room-bond', '0')) || 0;
  let savedCat = read('mao-room-cat', 'ahui');
  let savedSound = read('mao-room-sound', 'on') !== 'off';
  if (params.has('bond')) savedBond = Math.max(0, Number(params.get('bond')) || 0);
  if (params.has('cat')) savedCat = params.get('cat');
  if (savedCat !== 'xiaoju') savedCat = 'ahui';
  if (params.has('sound')) savedSound = params.get('sound') !== 'off';

  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#0c1219' : '#fbf5ec';

  const sound = new MAO.Sound();
  sound.setEnabled(savedSound);

  let bubbleTimer = 0, toastTimer = 0, hintGone = false, lastAuto = false;
  let last = performance.now();
  let uiAcc = 0, saveAcc = 0;

  function showBubble(text) {
    if (!text) return;
    firstTouch();
    bubble.textContent = text;
    bubble.classList.add('show');
    window.clearTimeout(bubbleTimer);
    bubbleTimer = window.setTimeout(() => bubble.classList.remove('show'), 2900);
  }
  function showToast(text) {
    toast.textContent = text;
    toast.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('show'), 2600);
  }
  function firstTouch() {
    if (hintGone) return;
    hintGone = true;
    hint.classList.add('hide');
  }

  function handleEvent(ev) {
    switch (ev.type) {
      case 'say': showBubble(ev.payload); break;
      case 'meow': sound.resume(); sound.meow(ev.payload || 1); break;
      case 'trill': sound.resume(); sound.trill(); break;
      case 'voice':
        sound.resume();
        if (ev.payload === 'trill') sound.trill();
        else sound.meow(0.95);
        break;
      case 'crunch': sound.resume(); sound.crunch(); break;
      case 'level':
        showToast('亲密度提升 · ' + ev.payload.name);
        tagline.textContent = ev.payload.note;
        window.setTimeout(() => { tagline.textContent = '两只真猫，在同一个房间'; }, 5200);
        break;
      case 'switch':
        updateCatUI();
        break;
      case 'pose':
        showToast((cat.profile.name) + ' · ' + ev.payload.label);
        break;
      case 'haptic':
        if (navigator.vibrate) { try { navigator.vibrate(ev.payload || 8); } catch (e) {} }
        break;
    }
  }

  const cat = new MAO.RoomCat({ onEvent: handleEvent });
  cat.theme = theme;
  cat.bond = savedBond;
  for (let i = 0; i < LEVELS.length; i++) if (cat.bond >= LEVELS[i].at) cat.levelIndex = i;

  function resize() {
    const rect = stage.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    cat.resize(w, h, dpr);
  }
  const ro = new ResizeObserver(resize);
  ro.observe(stage);

  function levelInfo() {
    let idx = 0;
    for (let i = 0; i < LEVELS.length; i++) if (cat.bond >= LEVELS[i].at) idx = i;
    const cur = LEVELS[idx], next = LEVELS[idx + 1];
    const pct = next ? Math.max(0, Math.min(1, (cat.bond - cur.at) / (next.at - cur.at))) : 1;
    return { idx, cur, next, pct };
  }
  function updateBondUI() {
    const info = levelInfo();
    bondLevel.textContent = info.cur.name;
    bondFill.style.width = (info.pct * 100).toFixed(1) + '%';
    bondTrack.setAttribute('aria-valuenow', String(Math.round(info.pct * 100)));
    bondTrack.setAttribute('aria-valuetext', info.cur.name + ' ' + Math.round(info.pct * 100) + '%');
  }
  function updateMood() {
    if (cat.refuse > 0) {
      moodText.textContent = cat.catId === 'xiaoju' ? '小橘甩了甩头：够了哦' : '它甩了甩头：够了哦';
      return;
    }
    if (cat.profile.photoImg) {
      if (cat.cat.state === 'jump') moodText.textContent = cat.profile.name + '跳过了茶几';
      else if (cat.cat.state === 'run') moodText.textContent = cat.profile.name + '跑过去了';
      else if (cat.cat.state === 'pet' || cat.purr > 0.45) moodText.textContent = cat.profile.name + '呼噜呼噜，靠过来了';
      else moodText.textContent = cat.profile.mood;
      return;
    }
    if (cat.catId === 'xiaoju') {
      if (cat.cat.state === 'jump') moodText.textContent = '小橘跳过了茶几';
      else if (cat.cat.state === 'run') moodText.textContent = '小橘跑过去了';
      else if (cat.cat.state === 'groom') moodText.textContent = '小橘在认真舔爪子';
      else if (cat.cat.state === 'lie') moodText.textContent = '小橘趴着，尾巴收好';
      else if (cat.cat.state === 'pet' || cat.purr > 0.45) moodText.textContent = '小橘眯起眼睛，呼噜…';
      else moodText.textContent = '小橘坐得端端正正';
      return;
    }
    if (cat.cat.state === 'jump') moodText.textContent = '阿灰跳过了茶几';
    else if (cat.cat.state === 'run') moodText.textContent = '阿灰跑过去了';
    else if (cat.cat.state === 'belly') moodText.textContent = '翻肚皮了，正等你摸';
    else if (cat.purr > 0.45) moodText.textContent = '呼噜声从房间里传出来';
    else if (cat.cat.state === 'walk') moodText.textContent = '它正在房间里巡视';
    else if (cat.cat.state === 'pet') moodText.textContent = '它停下来，把头凑过来';
    else moodText.textContent = '它在房间里，尾巴翘着';
  }

  function updateCatUI() {
    const p = cat.profile;
    catBadgeText.textContent = p.name + ' · ' + p.breed;
    catBadge.setAttribute('aria-label', '换一只猫，当前是' + p.name);
    hintText.textContent = p.hint;
    hintGone = false;
    hint.classList.remove('hide');
    tagline.textContent = '五只真猫，五种样子，在同一个房间';
    poseBtn.hidden = p.poses.length < 2;
    poseBtn.setAttribute('aria-label', p.id === 'xiaoju' ? '换姿势：坐、趴、舔毛' : '换姿势：站好、翻肚皮');
    renderCatMenu();
    updateMood();
  }

  function frame(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    if (!document.hidden) {
      cat.update(dt);
      cat.draw(ctx);
      sound.setLevel(cat.purr * (0.38 + 0.62 * cat.bliss));
      uiAcc += dt;
      if (uiAcc > 0.22) {
        uiAcc = 0;
        updateBondUI();
        updateMood();
        const on = !!cat.auto;
        if (on !== lastAuto) {
          lastAuto = on;
          autoBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
          autoChip.hidden = !on;
        }
      }
      saveAcc += dt;
      if (saveAcc > 2.5) { saveAcc = 0; write('mao-room-bond', Math.round(cat.bond)); }
    }
    requestAnimationFrame(frame);
  }

  let down = null;
  function localPoint(e) {
    const r = stage.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  stage.addEventListener('pointerdown', (e) => {
    const p = localPoint(e);
    down = { x: p.x, y: p.y, t: performance.now(), moved: 0, kind: 'floor' };
    try { stage.setPointerCapture(e.pointerId); } catch (err) {}
    sound.resume();
    if (cat.auto) cat.stopAuto();
    down.kind = cat.pointerDown(p.x, p.y, e.pointerType !== 'mouse');
    stage.classList.add('is-petting');
    firstTouch();
  });

  stage.addEventListener('pointermove', (e) => {
    const p = localPoint(e);
    if (down) down.moved = Math.max(down.moved, Math.hypot(p.x - down.x, p.y - down.y));
    cat.pointerMove(p.x, p.y, e.buttons > 0, e.pointerType !== 'mouse', performance.now());
    if (cat.hover) firstTouch();
  });

  stage.addEventListener('pointerup', (e) => {
    const p = localPoint(e);
    const now = performance.now();
    if (down && now - down.t < 320 && down.moved < 12 && down.kind === 'cat') cat.tap(p.x, p.y);
    down = null;
    stage.classList.remove('is-petting');
    cat.pointerUp();
  });

  stage.addEventListener('pointercancel', () => {
    down = null;
    stage.classList.remove('is-petting');
    cat.pointerUp();
  });

  stage.addEventListener('pointerleave', () => {
    cat.pointer.x = -999;
    cat.pointer.y = -999;
    cat.hover = false;
    cat.glow = 0;
    if (!down) cat.petting = false;
  });

  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target && e.target.closest && e.target.closest('button, input, a, [contenteditable]')) return;
    const k = e.key.toLowerCase();
    if (e.code === 'Space') {
      e.preventDefault();
      sound.resume();
      cat.tapAtCat();
      cat.bliss = Math.min(1, cat.bliss + 0.06);
      cat.bond += 1.2;
      const L = cat.catLayout();
      cat.burst('heart', L.x, L.floor - L.sh * 0.55, 2);
      firstTouch();
    } else if (k === 'a') toggleAuto();
    else if (k === 'p') { cat.nextPose(false); firstTouch(); }
    else if (k === 'f') feed();
    else if (k === 's') snapshot();
    else if (k === 'm') toggleSound();
    else if (k === 'd') toggleTheme();
    else if (k === 'l') toggleLight();
  });

  function toggleSound() {
    const next = !sound.enabled;
    sound.setEnabled(next);
    soundBtn.setAttribute('aria-checked', next ? 'true' : 'false');
    soundBtn.setAttribute('aria-label', next ? '声音' : '静音');
    write('mao-room-sound', next ? 'on' : 'off');
    if (next) { sound.resume(); sound.trill(); }
  }
  soundBtn.setAttribute('aria-checked', savedSound ? 'true' : 'false');
  soundBtn.addEventListener('click', toggleSound);

  function toggleTheme() {
    theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#0c1219' : '#fbf5ec';
    themeBtn.setAttribute('aria-checked', theme === 'dark' ? 'true' : 'false');
    cat.setTheme(theme);
    write('mao-room-theme', theme);
  }
  themeBtn.setAttribute('aria-checked', theme === 'dark' ? 'true' : 'false');
  themeBtn.addEventListener('click', toggleTheme);

  let lightOn = read('mao-room-light', 'on') !== 'off';
  function updateLightUI() {
    lightBtn.setAttribute('aria-checked', lightOn ? 'true' : 'false');
    lightBtn.setAttribute('aria-label', lightOn ? '房间灯：开' : '房间灯：关');
    lightBtn.classList.toggle('is-off', !lightOn);
  }
  function toggleLight() {
    lightOn = !lightOn;
    cat.setRoomLight(lightOn);
    updateLightUI();
    write('mao-room-light', lightOn ? 'on' : 'off');
    sound.resume();
    firstTouch();
  }
  lightBtn.addEventListener('click', toggleLight);
  updateLightUI();

  function toggleFull() {
    const app = document.querySelector('.app');
    if (!document.fullscreenElement) {
      (app.requestFullscreen ? app.requestFullscreen() : Promise.reject()).catch(() => {});
    } else if (document.exitFullscreen) {
      document.exitFullscreen();
    }
  }
  fullBtn.addEventListener('click', toggleFull);
  document.addEventListener('fullscreenchange', () => {
    fullBtn.setAttribute('aria-label', document.fullscreenElement ? '退出全屏' : '全屏');
    window.setTimeout(resize, 90);
  });

  function feed() {
    sound.resume();
    if (!cat.feed()) return;
    feedBtn.classList.add('active');
    window.setTimeout(() => feedBtn.classList.remove('active'), 900);
    firstTouch();
  }
  feedBtn.addEventListener('click', feed);

  const CAT_ORDER = ['ahui', 'xiaoju', 'blue', 'siam', 'maine', 'persian', 'sphynx', 'bengal'];
  function avatarFor(p) {
    if (p.id === 'ahui') return 'assets/cat-poster.png';
    if (p.id === 'xiaoju') return 'assets/xiaoju-sit.png';
    return p.photo;
  }
  function renderCatMenu() {
    catGrid.innerHTML = '';
    for (const id of CAT_ORDER) {
      const p = cat.profiles[id];
      if (!p) continue;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cat-card' + (id === cat.catId ? ' selected' : '');
      b.dataset.cat = id;
      b.setAttribute('aria-pressed', id === cat.catId ? 'true' : 'false');
      b.setAttribute('aria-label', p.name + ' · ' + p.breed);
      b.innerHTML = '<img src="' + avatarFor(p) + '" alt="" loading="lazy">'
        + '<span class="cat-name">' + p.name + '</span>'
        + '<span class="cat-breed">' + p.breed + '</span>';
      b.addEventListener('click', (e) => { e.stopPropagation(); selectCat(id); });
      catGrid.appendChild(b);
    }
  }
  function openCatMenu() {
    renderCatMenu();
    catMenu.hidden = false;
    catBadge.setAttribute('aria-expanded', 'true');
  }
  function closeCatMenu() {
    catMenu.hidden = true;
    catBadge.setAttribute('aria-expanded', 'false');
  }
  function toggleCatMenu() {
    sound.resume();
    if (catMenu.hidden) openCatMenu(); else closeCatMenu();
  }
  function selectCat(id) {
    if (!cat.switchCat(id)) return;
    write('mao-room-cat', id);
    sound.resume();
    sound.trill();
    updateCatUI();
    closeCatMenu();
  }
  catBadge.addEventListener('pointerdown', (e) => e.stopPropagation());
  catBadge.addEventListener('click', (e) => { e.stopPropagation(); toggleCatMenu(); });
  catMenu.addEventListener('pointerdown', (e) => e.stopPropagation());
  document.addEventListener('pointerdown', (e) => {
    if (catMenu.hidden) return;
    if (catMenu.contains(e.target) || catBadge.contains(e.target)) return;
    closeCatMenu();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !catMenu.hidden) { closeCatMenu(); catBadge.focus(); }
  });

  function poseNext() {
    sound.resume();
    if (cat.catId === 'ahui' && cat.cat.state === 'belly') {
      cat.getUp();
    } else {
      cat.nextPose(false);
    }
    firstTouch();
  }
  poseBtn.addEventListener('click', poseNext);

  function toggleAuto() {
    sound.resume();
    if (cat.auto) cat.stopAuto();
    else cat.startAuto();
    autoBtn.setAttribute('aria-pressed', cat.auto ? 'true' : 'false');
    autoChip.hidden = !cat.auto;
    lastAuto = !!cat.auto;
    firstTouch();
  }
  autoBtn.addEventListener('click', toggleAuto);

  function snapshot() {
    try {
      const out = document.createElement('canvas');
      out.width = canvas.width;
      out.height = canvas.height;
      const c = out.getContext('2d');
      c.drawImage(canvas, 0, 0);
      const dpr = cat.dpr;
      const barH = Math.round(86 * dpr);
      const grad = c.createLinearGradient(0, out.height - barH, 0, out.height);
      grad.addColorStop(0, 'rgba(20,14,10,0)');
      grad.addColorStop(0.45, 'rgba(20,14,10,0.55)');
      grad.addColorStop(1, 'rgba(20,14,10,0.82)');
      c.fillStyle = grad;
      c.fillRect(0, out.height - barH, out.width, barH);
      c.fillStyle = '#f8ead6';
      c.font = '600 ' + Math.round(27 * dpr) + 'px "PingFang SC", "Hiragino Sans GB", sans-serif';
      c.fillText('撸猫 · ' + cat.profile.name, 26 * dpr, out.height - barH + 38 * dpr);
      c.font = Math.round(13 * dpr) + 'px "PingFang SC", "Hiragino Sans GB", sans-serif';
      c.fillStyle = 'rgba(248,234,214,0.72)';
      c.fillText(levelInfo().cur.name + ' · ' + new Date().toLocaleDateString('zh-CN'), 26 * dpr, out.height - barH + 62 * dpr);
      c.textAlign = 'right';
      c.fillStyle = 'rgba(248,234,214,0.5)';
      c.fillText('素材 · Pexels', out.width - 26 * dpr, out.height - barH + 62 * dpr);
      out.toBlob((blob) => {
        if (!blob) { showToast('这个环境不能保存图片'); return; }
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = '撸猫-' + cat.profile.name + '-' + Date.now() + '.png';
        document.body.appendChild(a); a.click(); a.remove();
        window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        showToast('照片已保存');
      }, 'image/png');
    } catch (e) { showToast('这个环境不能保存图片'); }
  }
  snapBtn.addEventListener('click', snapshot);

  function saveNow() {
    write('mao-room-bond', Math.round(cat.bond));
    write('mao-room-theme', theme);
    write('mao-room-sound', sound.enabled ? 'on' : 'off');
    write('mao-room-cat', cat.catId);
  }
  window.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
  window.addEventListener('pagehide', saveNow);
  window.setInterval(saveNow, 8000);

  if (params.has('mood')) {
    const mood = params.get('mood');
    if (mood === 'belly') cat.flop();
    if (mood === 'happy') { cat.bliss = 0.9; cat.purr = 0.9; cat.bond = 420; }
    if (mood === 'walk') cat.goTo(cat.w * 0.8);
    if (mood === 'refuse') { cat.over = 1; cat.refuse = 1.4; cat.shake = 0.5; }
  }

  window.__MAO = {
    cat, sound,
    pose(bliss, over, purr, bond) {
      if (bliss != null) cat.bliss = bliss;
      if (over != null) cat.over = over;
      if (purr != null) cat.purr = purr;
      if (bond != null) {
        cat.bond = bond;
        cat.levelIndex = 0;
        for (let i = 0; i < LEVELS.length; i++) if (cat.bond >= LEVELS[i].at) cat.levelIndex = i;
      }
      updateBondUI();
    },
    setTheme(t) { theme = t; document.documentElement.dataset.theme = t; cat.setTheme(t); },
    feed, auto: toggleAuto, tap: (x, y) => cat.tap(x, y), snapshot,
    goTo: (x) => cat.goTo(x), flop: () => cat.flop(),
    switchCat: (id) => { const ok = cat.switchCat(id); if (ok) { write('mao-room-cat', id); updateCatUI(); closeCatMenu(); } return ok; },
    nextPose: () => cat.nextPose(false),
    ready: true
  };

  updateBondUI();
  updateMood();
  cat.load().then(() => {
    stage.classList.remove('loading');
    resize();
    if (savedCat !== 'ahui') cat.switchCat(savedCat);
    cat.setRoomLight(lightOn);
    updateLightUI();
    updateCatUI();
    requestAnimationFrame(frame);
  }).catch(() => {
    stage.classList.remove('loading');
    showToast('房间加载失败，刷新试试');
  });
})();
