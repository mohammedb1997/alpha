/* ألفا جيمنج — لعبة الثعبان */
(function () {
  const { $, Sfx, confetti, bgShapes } = AG;
  bgShapes(['🍎', '🍌', '🍇', '⭐', '🍓', '🐍', '🍉', '🍒']);

  const G = 20;                                  // عدد الخانات
  const FRUITS = ['🍎', '🍌', '🍇', '🍓', '🍉', '🍒', '🍊', '🥝'];
  const SKINS = [['#7cff6b', '#1fa85a'], ['#3ee6ff', '#3a63ff'], ['#ff4fa3', '#8b2bff'], ['#ffd23f', '#ff6a3d']];
  const DIRS = { u: [0, -1], d: [0, 1], l: [-1, 0], r: [1, 0] };
  const OPP = { u: 'd', d: 'u', l: 'r', r: 'l' };

  const cv = $('#cv'), ctx = cv.getContext('2d'), stage = $('#stage'), ov = $('#ov');
  let C = 24, W = 0;
  let mode = localStorage.getItem('ag_snake_mode') || 'walls';
  let skin = +(localStorage.getItem('ag_snake_skin') || 0);
  let snake, dir, queue, food, star, score, level, stepMs, acc, last, state = 'menu', particles = [], eaten;

  const bestKey = () => 'ag_snake_best_' + mode;
  const best = () => +(localStorage.getItem(bestKey()) || 0);

  function size() {
    const maxW = Math.min(innerWidth - 28, 612);
    const maxH = innerHeight - (matchMedia('(pointer: fine)').matches ? 190 : 340);
    C = Math.max(12, Math.floor(Math.min(maxW, maxH) / G));
    W = C * G;
    const dpr = devicePixelRatio || 1;
    cv.width = W * dpr; cv.height = W * dpr; cv.style.width = W + 'px'; cv.style.height = W + 'px';
    stage.style.width = W + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }

  function reset() {
    const m = G / 2 | 0;
    snake = [[m + 1, m], [m, m], [m - 1, m]];
    dir = 'r'; queue = []; score = 0; level = 1; stepMs = 140; acc = 0; eaten = 0; star = null; particles = [];
    placeFood(); hud();
  }

  function freeCell() {
    for (;;) {
      const p = [Math.random() * G | 0, Math.random() * G | 0];
      if (!snake.some(s => s[0] === p[0] && s[1] === p[1]) && !(food && food.x === p[0] && food.y === p[1])) return p;
    }
  }
  function placeFood() { const [x, y] = freeCell(); food = { x, y, e: AG.pick(FRUITS), t: 0 }; }

  function hud() {
    $('#score').textContent = score; $('#level').textContent = level; $('#best').textContent = best();
  }

  function turn(d) {
    if (state === 'menu' || state === 'over') { start(); }
    if (state !== 'play') return;
    const lastDir = queue.length ? queue[queue.length - 1] : dir;
    if (d === lastDir || d === OPP[lastDir] || queue.length > 2) return;
    queue.push(d);
  }

  function step() {
    if (queue.length) dir = queue.shift();
    const [dx, dy] = DIRS[dir];
    let x = snake[0][0] + dx, y = snake[0][1] + dy;
    if (mode === 'wrap') { x = (x + G) % G; y = (y + G) % G; }
    else if (x < 0 || y < 0 || x >= G || y >= G) return die();
    const grow = x === food.x && y === food.y;
    const body = grow ? snake : snake.slice(0, -1);
    if (body.some(s => s[0] === x && s[1] === y)) return die();
    snake.unshift([x, y]);
    if (grow) {
      score += 1; eaten++; burst(x, y, '#ffd23f'); Sfx.eat(); placeFood();
      if (eaten % 5 === 0) { level++; stepMs = Math.max(55, stepMs - 11); Sfx.start(); }
      if (!star && Math.random() < .28) { const [sx, sy] = freeCell(); star = { x: sx, y: sy, ttl: 7000 }; }
    } else snake.pop();
    if (star && x === star.x && y === star.y) { score += 5; burst(x, y, '#fff'); Sfx.ok(); star = null; }
    hud();
  }

  function die() {
    state = 'over'; Sfx.bad();
    try { navigator.vibrate && navigator.vibrate(250); } catch (e) {}
    stage.classList.remove('shake'); void stage.offsetWidth; stage.classList.add('shake');
    const record = score > best();
    if (record) { localStorage.setItem(bestKey(), score); setTimeout(() => { confetti(3000); Sfx.win(); }, 300); }
    hud();
    const msgs = score >= 40 ? ['أسطورة! 🐉', 'ثعبان محترف'] : score >= 20 ? ['رهيب! 🔥', 'قربت من القمة'] : score >= 8 ? ['حلو! 👏', 'تقدر أكثر'] : ['أوبس! 😅', 'جرّب مرة ثانية'];
    showOverlay(`<div class="e">${record ? '🏆' : '💥'}</div><h2>${record ? 'رقم قياسي جديد!' : msgs[0]}</h2>
      <div style="font-size:22px;font-weight:900">النقاط: ${score} • المستوى: ${level}</div>
      <div class="muted">${record ? 'كسرت أعلى نتيجة 🎉' : msgs[1]}</div>
      <button class="btn big lime" id="again">🔁 العب مرة ثانية</button>
      <button class="btn sm ghost" id="menu">⚙️ الإعدادات</button>`);
    $('#again').onclick = start; $('#menu').onclick = menu;
  }

  function burst(x, y, c) {
    for (let i = 0; i < 16; i++) particles.push({ x: (x + .5) * C, y: (y + .5) * C, vx: (Math.random() - .5) * 6, vy: (Math.random() - .5) * 6, life: 1, c });
  }

  /* ---------- الرسم ---------- */
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); ctx.fill(); }

  function draw(t) {
    t = t || 0;
    // الأرضية
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) { ctx.fillStyle = (x + y) % 2 ? '#24104f' : '#2a1460'; ctx.fillRect(x * C, y * C, C, C); }
    if (mode === 'walls') { ctx.strokeStyle = 'rgba(255,79,163,.7)'; ctx.lineWidth = 4; ctx.strokeRect(2, 2, W - 4, W - 4); }
    if (!snake) return;
    // الفاكهة
    const bob = Math.sin(t / 180) * C * .06;
    ctx.font = `${C * .82}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(food.e, (food.x + .5) * C, (food.y + .55) * C + bob);
    if (star) {
      ctx.save(); ctx.globalAlpha = star.ttl < 2000 ? (Math.sin(t / 60) > 0 ? 1 : .35) : 1;
      ctx.translate((star.x + .5) * C, (star.y + .5) * C); ctx.rotate(t / 400);
      ctx.font = `${C * .95}px serif`; ctx.fillText('⭐', 0, 0); ctx.restore();
    }
    // الثعبان
    const [c1, c2] = SKINS[skin], n = snake.length;
    snake.forEach((s, i) => {
      const k = i / Math.max(1, n - 1);
      ctx.fillStyle = mix(c1, c2, k);
      const pad = i === 0 ? 1 : 1.5 + k * C * .07;
      rr(s[0] * C + pad, s[1] * C + pad, C - pad * 2, C - pad * 2, C * .35);
    });
    // العيون
    const [hx, hy] = snake[0], [dx, dy] = DIRS[dir];
    const cx = (hx + .5) * C, cy = (hy + .5) * C, ox = -dy * C * .2, oy = dx * C * .2;
    [[1], [-1]].forEach(([sgn]) => {
      const ex = cx + ox * sgn + dx * C * .12, ey = cy + oy * sgn + dy * C * .12;
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ex, ey, C * .14, 0, 7); ctx.fill();
      ctx.fillStyle = '#1a0b3d'; ctx.beginPath(); ctx.arc(ex + dx * C * .05, ey + dy * C * .05, C * .07, 0, 7); ctx.fill();
    });
    // جزيئات
    particles.forEach(p => { ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.c; ctx.fillRect(p.x - 2, p.y - 2, 4, 4); });
    ctx.globalAlpha = 1;
  }
  function mix(a, b, k) {
    const pa = a.match(/\w\w/g).map(h => parseInt(h, 16)), pb = b.match(/\w\w/g).map(h => parseInt(h, 16));
    return 'rgb(' + pa.map((v, i) => Math.round(v + (pb[i] - v) * k)).join(',') + ')';
  }

  function loop(t) {
    const dt = Math.min(100, t - (last || t)); last = t;
    if (state === 'play') {
      acc += dt;
      while (acc >= stepMs && state === 'play') { acc -= stepMs; step(); }
      if (star) { star.ttl -= dt; if (star.ttl <= 0) star = null; }
    }
    particles.forEach(p => { p.x += p.vx; p.y += p.vy; p.life -= .035; });
    particles = particles.filter(p => p.life > 0);
    draw(t);
    requestAnimationFrame(loop);
  }

  /* ---------- الشاشات ---------- */
  function showOverlay(html) { ov.innerHTML = html; ov.classList.remove('hidden'); }
  function menu() {
    state = 'menu';
    showOverlay(`<div class="e">🐍</div><h2>الثعبان</h2>
      <div class="muted">كُل الفواكه 🍎 واجمع النجوم ⭐ (+5)</div>
      <div class="opt-label">الوضع</div>
      <div class="chips"><button class="chip ${mode === 'walls' ? 'on' : ''}" data-m="walls">🧱 بجدران</button><button class="chip ${mode === 'wrap' ? 'on' : ''}" data-m="wrap">🌀 بلا جدران</button></div>
      <div class="opt-label">لون الثعبان</div>
      <div class="skins">${SKINS.map((s, i) => `<span class="skin ${i === skin ? 'on' : ''}" data-s="${i}" style="background:linear-gradient(135deg,${s[0]},${s[1]})"></span>`).join('')}</div>
      <button class="btn big lime" id="play">▶️ ابدأ</button>`);
    ov.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { mode = b.dataset.m; localStorage.setItem('ag_snake_mode', mode); Sfx.click(); reset(); menu(); });
    ov.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { skin = +b.dataset.s; localStorage.setItem('ag_snake_skin', skin); Sfx.click(); menu(); });
    $('#play').onclick = start;
    hud();
  }
  function start() {
    reset(); ov.classList.add('hidden'); state = 'play'; acc = 0; Sfx.start();
  }
  function pause() {
    if (state === 'play') { state = 'pause'; showOverlay(`<div class="e">⏸️</div><h2>إيقاف مؤقت</h2><button class="btn big" id="resume">▶️ كمّل</button>`); $('#resume').onclick = pause; }
    else if (state === 'pause') { state = 'play'; ov.classList.add('hidden'); }
  }

  /* ---------- التحكم ---------- */
  const KEYS = { ArrowUp: 'u', ArrowDown: 'd', ArrowLeft: 'l', ArrowRight: 'r', w: 'u', s: 'd', a: 'l', d: 'r', W: 'u', S: 'd', A: 'l', D: 'r' };
  addEventListener('keydown', e => {
    if (KEYS[e.key]) { e.preventDefault(); turn(KEYS[e.key]); }
    else if (e.key === ' ' || e.key === 'p') { e.preventDefault(); if (state === 'menu' || state === 'over') start(); else pause(); }
  });
  let tx, ty;
  stage.addEventListener('touchstart', e => { tx = e.touches[0].clientX; ty = e.touches[0].clientY; }, { passive: true });
  stage.addEventListener('touchmove', e => {
    if (tx == null) return;
    const dx = e.touches[0].clientX - tx, dy = e.touches[0].clientY - ty;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) return;
    turn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'r' : 'l') : (dy > 0 ? 'd' : 'u'));
    tx = e.touches[0].clientX; ty = e.touches[0].clientY;
    e.preventDefault();
  }, { passive: false });
  stage.addEventListener('touchend', () => { tx = null; });
  $('#pad').addEventListener('touchstart', e => { const b = e.target.closest('[data-d]'); if (b) { e.preventDefault(); turn(b.dataset.d); } }, { passive: false });
  $('#pad').addEventListener('mousedown', e => { const b = e.target.closest('[data-d]'); if (b) turn(b.dataset.d); });
  $('#pauseBtn').onclick = pause;
  const mb = $('#muteBtn'), pm = () => mb.textContent = Sfx.muted ? '🔇' : '🔊'; pm();
  mb.onclick = () => { Sfx.toggle(); pm(); };
  addEventListener('resize', size);
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') pause(); });

  reset(); size(); menu(); requestAnimationFrame(loop);
})();
