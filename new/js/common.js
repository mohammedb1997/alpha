/* ألفا جيمنج — أدوات مشتركة */
(function () {
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => [...(el || document).querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pick = a => a[Math.random() * a.length | 0];

  /* الفرق الجاهزة */
  const TEAM_PRESETS = [
    { name: 'الصقور', emoji: '🦅', color: '#ff4d6d' },
    { name: 'الأمواج', emoji: '🌊', color: '#3a86ff' },
    { name: 'الأسود', emoji: '🦁', color: '#2ec27e' },
    { name: 'الصواعق', emoji: '⚡', color: '#ffbe0b' }
  ];
  const TEAM_EMOJIS = ['🦅', '🌊', '🦁', '⚡', '🔥', '🐺', '🚀', '🐯', '👑', '🌵', '🐉', '💎'];
  const TEAM_COLORS = ['#ff4d6d', '#3a86ff', '#2ec27e', '#ffbe0b', '#b14dff', '#ff8a3d', '#00c2c7', '#ff5ec4'];
  const AVATARS = ['😎', '🤓', '😺', '🐼', '🦊', '🐸', '🐵', '🦄', '🐙', '👽', '🤖', '🐧', '🐨', '🦖', '🐝', '🍉'];

  /* توست */
  let toastT;
  function toast(msg, err) {
    let t = $('#toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.toggle('err', !!err); t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2800);
  }

  /* أصوات بسيطة بدون ملفات */
  const Sfx = (() => {
    let ctx, muted = localStorage.getItem('ag_mute') === '1';
    function tone(freq, dur, type, vol, delay, slide) {
      if (muted) return;
      try {
        ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
        if (ctx.state === 'suspended') ctx.resume();
        const t0 = ctx.currentTime + (delay || 0);
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t0);
        if (slide) o.frequency.exponentialRampToValueAtTime(slide, t0 + dur);
        g.gain.setValueAtTime(vol || .18, t0); g.gain.exponentialRampToValueAtTime(.001, t0 + dur);
        o.connect(g).connect(ctx.destination); o.start(t0); o.stop(t0 + dur + .02);
      } catch (e) {}
    }
    return {
      get muted() { return muted; },
      toggle() { muted = !muted; localStorage.setItem('ag_mute', muted ? '1' : '0'); return muted; },
      click() { tone(660, .06, 'triangle', .12); },
      join() { tone(523, .1, 'triangle'); tone(784, .14, 'triangle', .18, .08); },
      buzz() { tone(220, .35, 'square', .2, 0, 440); },
      tick() { tone(1000, .04, 'square', .06); },
      ok() { [523, 659, 784, 1047].forEach((f, i) => tone(f, .16, 'triangle', .2, i * .08)); },
      bad() { tone(300, .25, 'sawtooth', .16, 0, 120); },
      eat() { tone(880, .07, 'triangle', .14, 0, 1320); },
      win() { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, .22, 'triangle', .22, i * .12)); },
      start() { [392, 523, 659].forEach((f, i) => tone(f, .14, 'square', .1, i * .1)); }
    };
  })();

  /* قصاصات احتفال */
  function confetti(ms) {
    let c = $('#confetti');
    if (!c) { c = document.createElement('canvas'); c.id = 'confetti'; document.body.appendChild(c); }
    const x = c.getContext('2d'); c.width = innerWidth; c.height = innerHeight;
    const cols = ['#ffd23f', '#ff4fa3', '#3ee6ff', '#7cff6b', '#ff8a3d', '#fff'];
    const ps = Array.from({ length: 180 }, () => ({ x: Math.random() * c.width, y: -20 - Math.random() * c.height * .6, vx: (Math.random() - .5) * 4, vy: 2 + Math.random() * 4, r: Math.random() * 6.28, vr: (Math.random() - .5) * .3, s: 6 + Math.random() * 8, c: pick(cols) }));
    const end = performance.now() + (ms || 3500);
    (function f(now) {
      x.clearRect(0, 0, c.width, c.height);
      ps.forEach(p => { p.x += p.vx; p.y += p.vy; p.vy += .04; p.r += p.vr; x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.c; x.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); x.restore(); });
      if (now < end) requestAnimationFrame(f); else x.clearRect(0, 0, c.width, c.height);
    })(performance.now());
  }

  /* QR */
  function renderQR(el, text, px) {
    const q = qrcode(0, 'M'); q.addData(text); q.make();
    const n = q.getModuleCount(), cell = Math.max(2, Math.floor((px || 260) / (n + 2)));
    el.innerHTML = q.createSvgTag({ cellSize: cell, margin: cell, scalable: true });
    const svg = el.querySelector('svg'); svg.style.width = '100%'; svg.style.height = 'auto'; svg.style.display = 'block';
  }

  /* الخلفية العائمة */
  function bgShapes(items) {
    const b = document.createElement('div'); b.className = 'bg-shapes';
    (items || ['؟', '★', 'أ', '⬢', '♥', 'ب', '✦', '؟', 'ج', '⬢', '✿', 'د']).forEach((s, i) => {
      const sp = document.createElement('span'); sp.textContent = s;
      sp.style.left = (i * 37 % 100) + '%'; sp.style.top = (i * 53 % 100) + '%';
      b.appendChild(sp);
    });
    document.body.prepend(b);
  }

  /* ============ بنك الأسئلة ============ */
  const LETTERS = ['أ', 'ب', 'ت', 'ث', 'ج', 'ح', 'خ', 'د', 'ذ', 'ر', 'ز', 'س', 'ش', 'ص', 'ض', 'ط', 'ظ', 'ع', 'غ', 'ف', 'ق', 'ك', 'ل', 'م', 'ن', 'ه', 'و', 'ي'];
  const CATS = ['ديني', 'قرآن', 'سيرة وصحابة', 'تاريخ', 'جغرافيا', 'مدن وعواصم', 'ثقافي', 'علوم', 'طب وصحة', 'حيوان ونبات', 'لغة وأدب', 'شخصيات', 'كورة', 'رياضة', 'أفلام ومسلسلات', 'فن وترفيه', 'أعلام ودول'];
  const DIFFS = { e: 'سهل', m: 'متوسط', h: 'صعب', x: 'خارق' };
  const TYPES = { open: 'سؤال وجواب', tf: 'صح أو خطأ', guess: 'خمّن الرقم', riddle: 'ألغاز', fill: 'أكمل', flag: 'أعلام الدول', order: 'رتّب الكلمات' };
  const BASIC = ['open', 'riddle', 'fill', 'guess'];
  const nl = ch => ({ 'ا': 'أ', 'إ': 'أ', 'آ': 'أ', 'ة': 'ه', 'ى': 'ي' }[ch] || ch);
  const words = a => a.split(/\s+/).filter(Boolean);
  let BANK = null;
  const Q = () => BANK || (BANK = (window.QBANK || []).map(([l, q, a, c, d, t], i) => ({ i, l, q, a, c, d, t: t || 'open' }))
    .concat((window.FLAGS || []).map(([code, name, d], k) => {
      const f = name.replace(/^ال/, ''); return { i: 1e6 + k, l: nl(name.startsWith('ال') && !['أ', 'ا', 'ل'].includes(f[0]) ? f[0] : name[0]), q: 'لمن هذا العلم؟', a: name, c: 'أعلام ودول', d, t: 'flag', img: 'vendor/flags/' + code + '.svg' }; })));
  /** «رتّب الكلمات»: أي سؤال إجابته 3–6 كلمات مختلفة */
  const orderOk = x => ['open', 'fill', 'riddle'].includes(x.t) && (n => n >= 3 && n <= 6)(words(x.a).length) && new Set(words(x.a)).size === words(x.a).length && words(x.a).every(w => /^[\u0621-\u064A\u064B-\u0652]{2,}$/.test(w));
  const toNum = s => +String(s).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/,/g, '');

  /** opts: { diff, cats[], types[] } — الأنواع الافتراضية بدون صح/خطأ */
  function QPicker(opts) {
    opts = opts || {};
    const all = Q();
    const used = new Set();
    const types = opts.types && opts.types.length ? opts.types : BASIC;
    const tOk = x => types.includes(x.t) || (types.includes('order') && orderOk(x));
    const dOk = x => !opts.diff || opts.diff === 'all' || x.d === opts.diff;
    const cOk = x => !opts.cats || !opts.cats.length || opts.cats.includes(x.c);
    const letterOk = x => x.t !== 'tf' && x.t !== 'flag' && x.a.length <= 30;
    function from(tiers) {
      for (const f of tiers) { const p = all.filter(x => !used.has(x.i) && f(x)); if (p.length) return p; }
      return null;
    }
    return {
      all,
      byLetter(l) {
        const base = x => x.l === l && letterOk(x);
        let pool = from([x => base(x) && dOk(x) && cOk(x), x => base(x) && cOk(x), base]);
        if (!pool) { all.filter(base).forEach(x => used.delete(x.i)); pool = all.filter(base); }
        const q = pick(pool); if (q) used.add(q.i); return q;
      },
      any() {
        const tiers = [x => tOk(x) && dOk(x) && cOk(x), x => tOk(x) && cOk(x), tOk];
        let pool = from(tiers);
        if (!pool) { used.clear(); pool = from(tiers) || all; }
        let q = pick(pool); used.add(q.i);
        if (types.includes('order') && orderOk(q) && (!types.includes(q.t) || Math.random() < .5)) {
          const w = words(q.a); let sh; do sh = shuffle(w); while (sh.join(' ') === w.join(' '));
          q = Object.assign({}, q, { t: 'order', orig: q.t, words: sh });
        }
        return q;
      },
      /** اختيار من متعدد: صح/خطأ لها خياران، وخمّن الرقم خيارات رقمية، والباقي خيارات من نفس الحرف والتصنيف والنوع */
      mcq(q) {
        if (q.t === 'tf') {
          const options = ['نعم', 'لا'].includes(q.a) ? ['نعم', 'لا'] : ['صح', 'خطأ'];
          return { options, correct: options.indexOf(q.a) };
        }
        if (q.t === 'guess') {
          const m = String(q.a).match(/^\s*([\d٠-٩][\d٠-٩,.]*)(.*)$/);
          const n = m ? toNum(m[1]) : NaN;
          if (isFinite(n) && n > 0) {
            const unit = m[2], year = n >= 1000 && n <= 2100 && !/[.,]/.test(m[1]), int = Number.isInteger(n), set = new Set([n]);
            const cand = year ? shuffle([1, 2, 3, 4, 5, 7, 10, 12, 15, 20, 25, 30]).flatMap(k => [n + k, n - k])
              : shuffle([.5, .6, .75, .8, 1.2, 1.25, 1.5, 2, 3]).map(f => int ? Math.max(1, Math.round(n * f)) : +(n * f).toFixed(1));
            if (n <= 12 && int) cand.unshift(...shuffle([n - 2, n - 1, n + 1, n + 2, n + 3].filter(v => v > 0)));
            for (const v of cand) { if (set.size === 4) break; if (v > 0) set.add(v); }
            if (set.size === 4) {
              const options = shuffle([...set]).map(v => v === n ? q.a : v.toLocaleString('en-US').replace(/,/g, year ? '' : ',') + unit);
              return { options, correct: options.indexOf(q.a) };
            }
          }
        }
        if (q.t === 'flag') {
          const fl = all.filter(x => x.t === 'flag' && x.i !== q.i), same = shuffle(fl.filter(x => x.d === q.d)), rest = shuffle(fl);
          const opts = []; for (const x of same.concat(rest)) { if (!opts.includes(x.a)) opts.push(x.a); if (opts.length === 3) break; }
          const options = shuffle([q.a, ...opts]); return { options, correct: options.indexOf(q.a) };
        }
        const norm = s => s.replace(/^ال/, '').trim();
        const taken = new Set([norm(q.a)]);
        const qw = x => (x.q.match(/^(من|ما|ماذا|أين|متى|كم|في أي|أي|لماذا|كيف)/) || [''])[0], w = qw(q);
        const score = x => (x.l === q.l ? 2 : 0) + (x.c === q.c ? 1 : 0) + (x.t === q.t ? 1 : 0) + (w && qw(x) === w ? 2.5 : 0) + Math.random() * .9;
        const cands = all.filter(x => x.i !== q.i && x.t !== 'tf' && x.t !== 'guess' && x.t !== 'flag' && x.a.length < 26).sort((a, b) => score(b) - score(a));
        const wrong = [];
        for (const x of cands) { const k = norm(x.a); if (!taken.has(k)) { taken.add(k); wrong.push(x.a); } if (wrong.length === 3) break; }
        const options = shuffle([q.a, ...wrong]);
        return { options, correct: options.indexOf(q.a) };
      }
    };
  }

  /* ============ محرك اللوحة السداسية ============ */
  function Hex(cols, rows) {
    const N = cols * rows;
    function nbrs(i) {
      const c = i % cols, r = (i / cols) | 0, odd = c % 2 === 1;
      const d = odd ? [[0, -1], [0, 1], [-1, 0], [-1, 1], [1, 0], [1, 1]] : [[0, -1], [0, 1], [-1, -1], [-1, 0], [1, -1], [1, 0]];
      return d.map(([dc, dr]) => [c + dc, r + dr]).filter(([x, y]) => x >= 0 && x < cols && y >= 0 && y < rows).map(([x, y]) => y * cols + x);
    }
    /** المسار الفائز: الفريق 0 يربط اليمين باليسار، الفريق 1 يربط الأعلى بالأسفل */
    function winPath(owner, team) {
      const starts = [], isEnd = i => team === 0 ? i % cols === cols - 1 : ((i / cols) | 0) === rows - 1;
      for (let k = 0; k < (team === 0 ? rows : cols); k++) { const i = team === 0 ? k * cols : k; if (owner[i] === team) starts.push(i); }
      const prev = new Map(starts.map(s => [s, -1])), q = starts.slice();
      while (q.length) {
        const cur = q.shift();
        if (isEnd(cur)) { const p = []; for (let x = cur; x !== -1; x = prev.get(x)) p.push(x); return p; }
        for (const nb of nbrs(cur)) if (!prev.has(nb) && owner[nb] === team) { prev.set(nb, cur); q.push(nb); }
      }
      return null;
    }
    function layout(hw) {
      const hh = hw * .866;
      return {
        W: (cols - 1) * hw * .75 + hw, H: (rows - 1) * hh + hh * 1.5,
        pos: i => { const c = i % cols, r = (i / cols) | 0; return { x: c * hw * .75, y: r * hh + (c % 2 ? hh / 2 : 0), w: hw, h: hh }; }
      };
    }
    function render(el, cells, opt) {
      opt = opt || {};
      const L = layout(opt.hw || 90);
      el.classList.add('hexboard');
      el.style.width = L.W + 'px'; el.style.height = L.H + 'px';
      el.innerHTML = '';
      cells.forEach((cell, i) => {
        const p = L.pos(i), d = document.createElement('div');
        d.className = 'hex';
        d.dataset.i = i;
        d.style.cssText = `left:${p.x}px;top:${p.y}px;width:${p.w}px;height:${p.h}px;font-size:${p.w * .36}px;`;
        if (cell.owner != null && opt.teams) { d.classList.add('owned'); d.style.background = opt.teams[cell.owner].color; }
        if (opt.active === i) d.classList.add('active');
        if (opt.win && opt.win.includes(i)) d.classList.add('win');
        if (!opt.onClick || cell.owner != null) d.classList.add('disabled');
        d.textContent = cell.letter;
        if (opt.onClick && cell.owner == null) d.addEventListener('click', () => opt.onClick(i));
        el.appendChild(d);
      });
      return L;
    }
    return { cols, rows, N, nbrs, winPath, layout, render };
  }

  window.AG = { $, $$, esc, shuffle, pick, toast, Sfx, confetti, renderQR, bgShapes, TEAM_PRESETS, TEAM_EMOJIS, TEAM_COLORS, AVATARS, LETTERS, CATS, DIFFS, TYPES, QPicker, Hex };
})();
