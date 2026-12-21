/* ألفا جيمنج — سلّم وثعبان الأسئلة (جهاز واحد، 2–6 فرق) */
(() => {
  const { $, $$, esc, shuffle, pick, toast, Sfx, confetti, bgShapes, TEAM_EMOJIS, QPicker, DIFFS, CATS, TYPES } = AG;
  bgShapes(['🎲', '🪜', '🐍', '★', '؟', '🎁', '⬢', '🛡️', '✦', '🎲', '🐍', '؟']);

  const LADDERS = { 4: 24, 13: 46, 34: 64, 58: 79, 75: 93 };
  const SNAKES = { 27: 9, 49: 31, 68: 52, 88: 67, 97: 81 };
  const SPECIALS = { 18: 'shield', 33: 'gift', 44: 'double', 55: 'trap', 72: 'gift', 83: 'shield' };
  const SP_ICON = { gift: '🎁', shield: '🛡️', double: '✖️2', trap: '🕳️' };
  const PTS = { e: 10, m: 15, h: 25, x: 35 };
  const FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
  const PRESETS = [
    { name: 'الصقور', emoji: '🦅', color: '#ff4d6d' }, { name: 'الأمواج', emoji: '🌊', color: '#3a86ff' },
    { name: 'الأسود', emoji: '🦁', color: '#2ec27e' }, { name: 'الصواعق', emoji: '⚡', color: '#f2a516' },
    { name: 'النجوم', emoji: '⭐', color: '#b14dff' }, { name: 'البراكين', emoji: '🔥', color: '#ff8a3d' }
  ];
  const COLORS = ['#ff4d6d', '#3a86ff', '#2ec27e', '#f2a516', '#b14dff', '#ff8a3d', '#00c2c7', '#ff5ec4'];
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  /* ---------- الإعداد ---------- */
  const saved = JSON.parse(localStorage.getItem('ag_race_setup') || 'null') || {};
  const cfg = Object.assign({ count: 2, mode: 'mcq', time: 30, diff: 'all', finish: 'exact', penalty: 'none', specials: true, cat: 'all', qtype: 'mix' }, saved);
  if (cfg.cat !== 'all' && !CATS.includes(cfg.cat)) cfg.cat = 'all';
  const teamsCfg = PRESETS.map((p, i) => Object.assign({}, p, (saved.teams || [])[i] || {}));

  function chips(el, list, key, after) {
    el.innerHTML = list.map(([v, t]) => `<button class="chip ${cfg[key] === v ? 'on' : ''}" data-v="${v}">${t}</button>`).join('');
    el.onclick = e => {
      const b = e.target.closest('.chip'); if (!b) return;
      const v = list.find(x => String(x[0]) === b.dataset.v)[0];
      cfg[key] = v; Sfx.click(); chips(el, list, key, after); after && after();
    };
  }
  function renderTeamsCfg() {
    $('#tlist').innerHTML = teamsCfg.slice(0, cfg.count).map((t, i) => `
      <div class="trow" data-i="${i}">
        <button class="em" style="background:${t.color}" data-act="emoji">${t.emoji}</button>
        <input class="input" maxlength="20" value="${esc(t.name)}" data-act="name" aria-label="اسم الفريق ${i + 1}">
        <div class="cols">${COLORS.map(c => `<i style="background:${c}" class="${c === t.color ? 'on' : ''}" data-c="${c}"></i>`).join('')}</div>
      </div>`).join('');
  }
  $('#tlist').addEventListener('click', e => {
    const row = e.target.closest('.trow'); if (!row) return; const t = teamsCfg[row.dataset.i];
    if (e.target.dataset.act === 'emoji') { const k = TEAM_EMOJIS.indexOf(t.emoji); t.emoji = TEAM_EMOJIS[(k + 1) % TEAM_EMOJIS.length]; Sfx.click(); renderTeamsCfg(); }
    if (e.target.dataset.c) { t.color = e.target.dataset.c; Sfx.click(); renderTeamsCfg(); }
  });
  $('#tlist').addEventListener('input', e => { if (e.target.dataset.act === 'name') teamsCfg[e.target.closest('.trow').dataset.i].name = e.target.value; });

  chips($('#cntChips'), [2, 3, 4, 5, 6].map(n => [n, n + ' فرق']), 'count', renderTeamsCfg);
  chips($('#typeChips'), [['mix', '🌈 منوّع'], ['open', '❓ سؤال وجواب'], ['tf', '✅ صح أو خطأ'], ['guess', '🔢 خمّن الرقم'], ['riddle', '🧩 ألغاز'], ['fill', '✍️ أكمل'], ['flag', '🏳️ أعلام الدول'], ['order', '🔀 رتّب الكلمات']], 'qtype');
  chips($('#modeChips'), [['mcq', '🔘 أزرار خيارات'], ['open', '🎤 شفهي (المقدّم يحكم)']], 'mode');
  chips($('#timeChips'), [[0, '∞ بدون مؤقت'], [20, '20 ث'], [30, '30 ث'], [60, '60 ث']], 'time');
  chips($('#diffChips'), [['all', 'منوّع'], ['e', 'سهل'], ['m', 'متوسط'], ['h', 'صعب'], ['x', 'خارق 🔥']], 'diff');
  chips($('#catChips'), [['all', '🌈 الكل'], ...CATS.map(c => [c, c])], 'cat');
  chips($('#finChips'), [['exact', '🎯 العدد الدقيق'], ['bounce', '↩️ ارتداد الزائد']], 'finish');
  chips($('#penChips'), [['none', '😌 بدون عقوبة'], ['back', '⬇️ رجوع 3 خانات']], 'penalty');
  chips($('#spChips'), [[true, '🎁 مفعّلة'], [false, 'بدون']], 'specials');
  renderTeamsCfg();

  /* ---------- الحالة ---------- */
  let G = null, picker = null, busy = false, timer = null;
  const save = () => { if (G) sessionStorage.setItem('ag_race_state', JSON.stringify(Object.assign({}, G, { q: null }))); };

  function start() {
    const teams = teamsCfg.slice(0, cfg.count).map((t, i) => ({ id: i, name: (t.name || '').trim() || PRESETS[i].name, emoji: t.emoji, color: t.color, pos: 1, score: 0, shield: false, dbl: false, right: 0 }));
    if (new Set(teams.map(t => t.color)).size !== teams.length) return toast('اختاروا لوناً مختلفاً لكل فريق 🎨', true);
    localStorage.setItem('ag_race_setup', JSON.stringify(Object.assign({}, cfg, { teams: teamsCfg })));
    G = { cfg: Object.assign({}, cfg), teams, cur: 0, round: 1, phase: 'choose', roll: null, notice: `الدور على ${teams[0].emoji} ${teams[0].name} — اسحبوا سؤالاً!`, winner: null, used: [] };
    boot(); Sfx.start();
  }
  function boot() {
    const qt = G.cfg.qtype || 'mix';
    picker = QPicker({ types: qt === 'mix' ? Object.keys(TYPES) : [qt], diff: G.cfg.diff, cats: G.cfg.cat && G.cfg.cat !== 'all' ? [G.cfg.cat] : [] });
    $('#v-setup').classList.add('hidden'); $('#v-win').classList.add('hidden'); $('#v-game').classList.remove('hidden');
    $('#restartBtn').classList.remove('hidden');
    buildBoard(); render(); save();
  }
  $('#startBtn').onclick = start;
  $('#restartBtn').onclick = () => {
    if (G && G.phase !== 'won' && !confirm('إنهاء اللعبة الحالية والرجوع للإعداد؟')) return;
    clearInterval(timer); G = null; sessionStorage.removeItem('ag_race_state'); closeModal();
    $('#v-game').classList.add('hidden'); $('#v-win').classList.add('hidden'); $('#v-setup').classList.remove('hidden'); $('#restartBtn').classList.add('hidden');
  };

  /* ---------- اللوحة ---------- */
  // الخانة 1 أسفل اليمين (مناسب للعربية)، والمسار يتعرّج صعوداً
  function cellRC(n) { const fb = (n - 1) / 10 | 0, off = (n - 1) % 10; return { row: 9 - fb, col: fb % 2 ? off : 9 - off }; }
  function center(n) { const { row, col } = cellRC(n); return { x: col * 10 + 5, y: row * 10 + 5 }; }

  function buildBoard() {
    const num = {}; for (let n = 1; n <= 100; n++) { const { row, col } = cellRC(n); num[row * 10 + col] = n; }
    let h = '';
    for (let k = 0; k < 100; k++) {
      const n = num[k], r = k / 10 | 0, c = k % 10;
      const cls = n === 1 ? 'start' : n === 100 ? 'goal' : ['a', 'b', 'c', 'd'][(r + c) % 4];
      const sp = n === 100 ? '🏆' : n === 1 ? '🚩' : (G.cfg.specials && SPECIALS[n] ? SP_ICON[SPECIALS[n]] : '');
      h += `<div class="cell ${cls}" data-n="${n}">${n}${sp ? `<span class="sp">${sp}</span>` : ''}</div>`;
    }
    $('#board').innerHTML = h;
    $('#over').innerHTML = drawOverlay();
  }

  function drawOverlay() {
    let s = `<defs>
      
      ${Object.keys(SNAKES).map((k, i) => `<linearGradient id="sg${i}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${['#2ec27e', '#ff4fa3', '#b14dff', '#ff8a3d', '#3a86ff'][i % 5]}"/><stop offset="1" stop-color="${['#0f7a4c', '#b0236a', '#6a1fb0', '#b5520f', '#1b4fb0'][i % 5]}"/></linearGradient>`).join('')}
    </defs>`;
    // السلالم
    for (const [a, b] of Object.entries(LADDERS)) {
      const p = center(+a), q = center(+b), dx = q.x - p.x, dy = q.y - p.y, L = Math.hypot(dx, dy), nx = -dy / L * 1.9, ny = dx / L * 1.9;
      s += `<g opacity=".95" filter="drop-shadow(0 .6px .4px rgba(0,0,0,.4))">`;
      const steps = Math.max(3, Math.round(L / 3.6));
      for (let i = 1; i < steps; i++) { const t = i / steps, x = p.x + dx * t, y = p.y + dy * t; s += `<line x1="${x + nx}" y1="${y + ny}" x2="${x - nx}" y2="${y - ny}" stroke="#e8b56a" stroke-width=".9" stroke-linecap="round"/>`; }
      s += `<line x1="${p.x + nx}" y1="${p.y + ny}" x2="${q.x + nx}" y2="${q.y + ny}" stroke="#a8641f" stroke-width="1.2" stroke-linecap="round"/>`;
      s += `<line x1="${p.x - nx}" y1="${p.y - ny}" x2="${q.x - nx}" y2="${q.y - ny}" stroke="#a8641f" stroke-width="1.2" stroke-linecap="round"/></g>`;
    }
    // الثعابين
    Object.entries(SNAKES).forEach(([a, b], idx) => {
      const p = center(+a), q = center(+b), dx = q.x - p.x, dy = q.y - p.y, L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L;
      const waves = Math.max(2, Math.round(L / 9)), pts = [];
      for (let i = 0; i <= 40; i++) { const t = i / 40, amp = 2.6 * Math.sin(t * Math.PI * waves) * (1 - t * .5); pts.push([p.x + dx * t + nx * amp, p.y + dy * t + ny * amp]); }
      const d = 'M' + pts.map(([x, y]) => x.toFixed(2) + ' ' + y.toFixed(2)).join(' L');
      s += `<g filter="drop-shadow(0 .7px .5px rgba(0,0,0,.45))">
        <path d="${d}" fill="none" stroke="url(#sg${idx})" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="${d}" fill="none" stroke="rgba(255,255,255,.45)" stroke-width=".7" stroke-dasharray="1 2.2" stroke-linecap="round"/>
        <ellipse cx="${p.x}" cy="${p.y}" rx="2.4" ry="2.1" fill="url(#sg${idx})"/>
        <circle cx="${p.x - .9}" cy="${p.y - .5}" r=".65" fill="#fff"/><circle cx="${p.x + .9}" cy="${p.y - .5}" r=".65" fill="#fff"/>
        <circle cx="${p.x - .9}" cy="${p.y - .4}" r=".3" fill="#111"/><circle cx="${p.x + .9}" cy="${p.y - .4}" r=".3" fill="#111"/>
        <path d="M${p.x} ${p.y + 1.6} l0 1.2 l-.5 .6 M${p.x} ${p.y + 2.8} l.5 .6" stroke="#ff2e4d" stroke-width=".35" fill="none" stroke-linecap="round"/>
      </g>`;
    });
    return s;
  }

  function placeTokens() {
    const box = $('#toks'), byCell = {};
    G.teams.forEach(t => (byCell[t.pos] = byCell[t.pos] || []).push(t.id));
    G.teams.forEach(t => {
      let el = box.querySelector(`[data-t="${t.id}"]`);
      if (!el) { el = document.createElement('div'); el.className = 'tok'; el.dataset.t = t.id; box.appendChild(el); }
      el.style.background = t.color; el.textContent = t.emoji;
      const grp = byCell[t.pos], k = grp.indexOf(t.id), c = center(t.pos);
      const off = grp.length > 1 ? 2.6 : 0, ang = (k / grp.length) * Math.PI * 2;
      el.style.left = (c.x + Math.cos(ang) * off) + '%'; el.style.top = (c.y + Math.sin(ang) * off) + '%';
      el.classList.toggle('cur', t.id === G.teams[G.cur].id && G.phase !== 'won');
    });
  }

  /* ---------- العرض ---------- */
  function render() {
    const t = G.teams[G.cur];
    $('#turn').style.background = `linear-gradient(135deg, ${t.color}, color-mix(in srgb, ${t.color} 60%, #000))`;
    $('#turn').innerHTML = `<small>الجولة ${G.round} • الدور على</small><b>${t.emoji} ${esc(t.name)}</b>`;
    $('#notice').textContent = G.notice;
    const sorted = G.teams.slice().sort((a, b) => b.pos - a.pos || b.score - a.score);
    $('#teams').innerHTML = sorted.map(x => `
      <div class="team ${x.id === t.id ? 'cur' : ''}">
        <div class="av" style="background:${x.color}">${x.emoji}</div>
        <div class="nm">${esc(x.name)}<small>⭐ ${x.score} نقطة ${x.shield ? '• 🛡️' : ''} ${x.dbl ? '• ✖️2' : ''}</small></div>
        <div class="pos">${x.pos}<small>الخانة</small></div>
        <div class="bar"><i style="width:${x.pos}%;background:${x.color}"></i></div>
      </div>`).join('');
    const a = $('#act');
    if (G.phase === 'choose') a.innerHTML = `<button class="btn big main-act" id="go">🃏 اسحبوا سؤالاً</button>`;
    else if (G.phase === 'roll') a.innerHTML = `<div class="die" id="die" title="ارمِ النرد">${G.roll ? FACES[G.roll - 1] : '🎲'}</div><button class="btn big main-act lime" id="go">🎲 ارموا النرد!</button>`;
    else if (G.phase === 'moving') a.innerHTML = `<div class="die">${FACES[G.roll - 1]}</div>`;
    else if (G.phase === 'result') a.innerHTML = `${G.roll ? `<div class="die">${FACES[G.roll - 1]}</div>` : ''}<button class="btn big main-act cyan" id="go">الدور التالي ←</button>`;
    else a.innerHTML = '';
    const go = $('#go'); if (go) go.onclick = mainAction;
    const die = $('#die'); if (die && G.phase === 'roll') die.onclick = mainAction;
    placeTokens();
  }

  function mainAction() {
    if (busy || !G) return;
    if (G.phase === 'choose') return openQuestion();
    if (G.phase === 'roll') return doRoll();
    if (G.phase === 'result') return nextTurn();
  }

  /* ---------- السؤال ---------- */
  function openQuestion() {
    const q = picker.any(); if (!q) return toast('لا توجد أسئلة متاحة', true);
    G.used.push(q.i);
    const m = G.cfg.mode === 'mcq' && q.t !== 'order' ? picker.mcq(q) : null;
    G.q = { q, m, seq: [], picked: null, shown: false, done: false, ends: G.cfg.time ? Date.now() + G.cfg.time * 1000 : 0 };
    G.phase = 'question'; Sfx.start(); renderQ(); startTimer();
  }
  function renderQ() {
    const { q, m, picked, shown, done } = G.q, t = G.teams[G.cur];
    const box = $('#qbox'); box.style.setProperty('--qc', t.color);
    box.innerHTML = `
      <div class="qhead">
        <span class="pill" style="background:${t.color}">${t.emoji} ${esc(t.name)}</span>
        ${G.cfg.time && !done ? `<div class="ring" id="ring"><span></span></div>` : ''}
        <span class="pill">${TYPES[q.t] && q.t !== 'open' ? TYPES[q.t] + ' • ' : ''}${esc(q.c)} • ${DIFFS[q.d] || ''} • +${PTS[q.d] || 10}</span>
      </div>
      <div class="qtext">${esc(q.q)}</div>
      ${q.img ? `<img class="qimg pop" src="${q.img}" alt="علم">` : ''}
      ${q.t === 'flag' ? `<div class="qhint">اسم الدولة يبدأ بحرف <b>${esc(q.l)}</b></div>` : q.t === 'order' ? `<div class="qhint">🔀 رتّب الكلمات لتكوين الإجابة</div>${orderUI()}` : q.l && q.t !== 'tf' ? `<div class="qhint">الإجابة تبدأ بحرف <b>${esc(q.l)}</b></div>` : `<div class="qhint">${TYPES[q.t] || ''}</div>`}
      ${m ? `<div class="opts ${m.options.length === 2 ? 'two' : ''}">${m.options.map((o, i) => {
        let cls = ''; if (done) cls = i === m.correct ? 'right' : i === picked ? 'wrong' : 'dim';
        return `<button class="opt ${cls}" data-i="${i}" ${done ? 'disabled' : ''}>${esc(o)}</button>`; }).join('')}</div>` : ''}
      ${(!m && shown) ? `<div class="answer pop">✅ ${esc(q.a)}</div>` : ''}
      <div class="qacts">${qActions()}</div>`;
    $('#modal').classList.remove('hidden');
    box.querySelectorAll('.opt').forEach(b => b.onclick = () => pickOpt(+b.dataset.i));
    box.querySelectorAll('[data-w]').forEach(b => b.onclick = () => pickWord(+b.dataset.w));
    const ub = $('#undoW'); if (ub) ub.onclick = () => { G.q.seq.pop(); Sfx.click(); renderQ(); };
    box.querySelectorAll('[data-j]').forEach(b => b.onclick = () => judge(b.dataset.j === '1'));
    const rv = $('#reveal'); if (rv) rv.onclick = reveal;
    const cl = $('#qclose'); if (cl) cl.onclick = afterQuestion;
    tickRing();
  }
  function qActions() {
    const { m, shown, done } = G.q;
    if (done) return `<button class="btn big ${G.q.ok ? 'lime' : 'cyan'}" id="qclose">${G.q.ok ? '🎲 إلى النرد!' : 'متابعة ←'}</button>`;
    if (m) return '';
    if (G.q.q.t === 'order' && !shown) return G.q.seq.length ? `<button class="btn ghost" id="undoW">↩️ تراجع</button>` : '';
    if (!shown) return `<button class="btn big" id="reveal">👁️ أظهر الإجابة</button><button class="btn ok" data-j="1">✓ صح</button><button class="btn bad" data-j="0">✗ خطأ</button>`;
    return `<button class="btn big ok" data-j="1">✓ إجابة صحيحة</button><button class="btn big bad" data-j="0">✗ إجابة خاطئة</button>`;
  }
  function orderUI() {
    const { q, seq, done } = G.q;
    const line = done ? q.a.split(/\s+/) : seq.map(i => q.words[i]);
    return `<div class="oline ${done ? (G.q.ok ? 'ok' : 'bad') : ''}">${line.length ? line.map(w => `<span>${esc(w)}</span>`).join('') : '<i>اضغطوا الكلمات بالترتيب…</i>'}</div>
      ${done ? '' : `<div class="owords">${q.words.map((w, i) => `<button class="oword" data-w="${i}" ${seq.includes(i) ? 'disabled' : ''}>${esc(w)}</button>`).join('')}</div>`}`;
  }
  function pickWord(i) {
    const Q = G.q; if (!Q || Q.done || Q.seq.includes(i)) return;
    Q.seq.push(i); Sfx.click();
    if (Q.seq.length === Q.q.words.length) {
      const got = Q.seq.map(k => Q.q.words[k]).join(' '), want = Q.q.a.split(/\s+/).join(' ');
      return judge(got === want);
    }
    renderQ();
  }
  function reveal() { if (G.q && !G.q.done) { G.q.shown = true; Sfx.click(); renderQ(); } }
  function pickOpt(i) { if (!G.q || G.q.done) return; G.q.picked = i; judge(i === G.q.m.correct); }
  function judge(ok, timeout) {
    const Q = G.q; if (!Q || Q.done) return;
    clearInterval(timer); Q.done = true; Q.ok = ok; Q.shown = true;
    const t = G.teams[G.cur];
    if (ok) {
      const p = PTS[Q.q.d] || 10; t.score += p; t.right++;
      G.notice = `إجابة صحيحة! +${p} نقطة 🎉 ارموا النرد.`; Sfx.ok(); confetti(1200);
    } else {
      let msg = timeout ? '⏰ انتهى الوقت!' : '❌ إجابة غير صحيحة.';
      msg += ` الإجابة: ${Q.q.a}.`;
      if (G.cfg.penalty === 'back' && t.pos > 1) {
        if (t.shield) { t.shield = false; msg += ' الدرع حماكم من الرجوع 🛡️'; }
        else { t.pos = Math.max(1, t.pos - 3); msg += ' رجعتم 3 خانات ⬇️'; }
      } else msg += ' القادم أحلى!';
      G.notice = msg; Sfx.bad();
      const box = $('#qbox'); box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake');
    }
    renderQ(); save();
  }
  function afterQuestion() {
    if (!G.q || !G.q.done) return;
    const ok = G.q.ok; G.q = null; closeModal();
    G.phase = ok ? 'roll' : 'result'; G.roll = null; render(); save();
  }
  function closeModal() { $('#modal').classList.add('hidden'); clearInterval(timer); }
  function startTimer() {
    clearInterval(timer); if (!G.q.ends) return;
    let last = -1;
    timer = setInterval(() => {
      if (!G || !G.q || G.q.done) return clearInterval(timer);
      const s = Math.ceil((G.q.ends - Date.now()) / 1000);
      tickRing();
      if (s !== last) { last = s; if (s > 0 && s <= 5) Sfx.tick(); }
      if (s <= 0) {
        clearInterval(timer);
        if (G.q.m) judge(false, true);
        else { G.q.shown = true; renderQ(); toast('⏰ انتهى الوقت — احكم على الإجابة', true); }
      }
    }, 200);
  }
  function tickRing() {
    const r = $('#ring'); if (!r || !G.q || !G.q.ends) return;
    const left = Math.max(0, G.q.ends - Date.now()), s = Math.ceil(left / 1000);
    r.style.setProperty('--p', (left / (G.cfg.time * 1000)) * 100); r.querySelector('span').textContent = s;
    r.classList.toggle('low', s <= 5);
  }

  /* ---------- النرد والحركة ---------- */
  async function doRoll() {
    busy = true; G.phase = 'moving';
    const die = $('#die'); let v = 1;
    if (die) { die.classList.add('roll'); for (let i = 0; i < 9; i++) { v = 1 + Math.random() * 6 | 0; die.textContent = FACES[v - 1]; Sfx.tick(); await sleep(70); } }
    const buf = new Uint8Array(1); do crypto.getRandomValues(buf); while (buf[0] >= 252);
    G.roll = buf[0] % 6 + 1; render(); Sfx.click();
    await sleep(350); await move(); busy = false;
  }
  async function move() {
    const t = G.teams[G.cur], steps = G.roll * (t.dbl ? 2 : 1); t.dbl = false;
    let note = `🎲 ${G.roll}${steps !== G.roll ? ` × 2 = ${steps}` : ''}. `;
    if (G.cfg.finish === 'exact' && t.pos + steps > 100) {
      note += `تحتاجون ${100 - t.pos} بالضبط للوصول إلى 100 — تبقون مكانكم.`;
    } else {
      let dir = 1;
      for (let i = 0; i < steps; i++) { if (t.pos === 100) dir = -1; t.pos += dir; placeTokens(); Sfx.eat(); await sleep(230); }
      const landed = t.pos; hit(landed);
      if (LADDERS[landed]) {
        await sleep(250); t.pos = LADDERS[landed]; await slide(); Sfx.ok();
        note += `🪜 سلّم! من ${landed} إلى ${t.pos}.`;
      } else if (SNAKES[landed]) {
        await sleep(250);
        if (t.shield) { t.shield = false; note += '🛡️ الدرع حماكم من الثعبان!'; Sfx.ok(); }
        else { t.pos = SNAKES[landed]; await slide(); Sfx.bad(); note += `🐍 ثعبان! نزلتم من ${landed} إلى ${t.pos}.`; }
      } else if (G.cfg.specials && SPECIALS[landed]) {
        const k = SPECIALS[landed];
        if (k === 'gift') { t.score += 10; note += '🎁 هدية! +10 نقاط.'; Sfx.ok(); }
        if (k === 'shield') { t.shield = true; note += '🛡️ حصلتم على درع يحميكم مرة واحدة.'; Sfx.ok(); }
        if (k === 'double') { t.dbl = true; note += '✖️2 رميتكم القادمة مضاعفة!'; Sfx.ok(); }
        if (k === 'trap') {
          if (t.shield) { t.shield = false; note += '🛡️ الدرع حماكم من الفخ!'; }
          else { await sleep(250); t.pos = Math.max(1, landed - 10); await slide(); Sfx.bad(); note += '🕳️ فخ! رجوع 10 خانات.'; }
        }
      } else note += `وصلتم للخانة ${t.pos}.`;
    }
    G.notice = note;
    if (t.pos === 100) return win(t);
    G.phase = 'result'; render(); save();
  }
  async function slide() {
    const el = $(`.tok[data-t="${G.teams[G.cur].id}"]`); el && el.classList.add('slide');
    placeTokens(); await sleep(760); el && el.classList.remove('slide');
  }
  function hit(n) { const c = $(`.cell[data-n="${n}"]`); if (c) { c.classList.remove('hit'); void c.offsetWidth; c.classList.add('hit'); } }

  function nextTurn() {
    G.cur = (G.cur + 1) % G.teams.length; if (G.cur === 0) G.round++;
    const t = G.teams[G.cur]; G.phase = 'choose'; G.roll = null;
    G.notice = `الدور على ${t.emoji} ${t.name} — اسحبوا سؤالاً!`; Sfx.click(); render(); save();
  }

  /* ---------- الفوز ---------- */
  function win(t) {
    G.phase = 'won'; G.winner = t.id; G.notice = `${t.name} وصلوا إلى 100! 🏆`; render(); save();
    Sfx.win(); confetti(5000);
    setTimeout(() => {
      const r = G.teams.slice().sort((a, b) => (b.id === G.winner) - (a.id === G.winner) || b.pos - a.pos || b.score - a.score);
      const order = [r[1], r[0], r[2]].filter(Boolean), H = { 0: 190, 1: 140, 2: 105 };
      $('#v-win').innerHTML = `
        <div style="font-size:90px" class="pop">🏆</div>
        <h1 class="title-xl">مبروك <span class="grad-text">${esc(t.name)}</span>!</h1>
        <p class="muted" style="font-size:20px">وصلوا الخانة 100 أولاً بعد ${G.round} جولات</p>
        <div class="podium">${order.map(x => { const k = r.indexOf(x); return `<div style="background:${x.color};height:${H[k]}px"><div class="e">${x.emoji}</div><b>${esc(x.name)}</b><div>${['🥇', '🥈', '🥉'][k]} • الخانة ${x.pos}</div><small>⭐ ${x.score} • ✓ ${x.right}</small></div>`; }).join('')}</div>
        <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap">
          <button class="btn big" id="again">🔁 نفس الفرق مرة ثانية</button>
          <button class="btn big ghost" id="toSetup">⚙️ إعداد جديد</button>
          <a class="btn big ghost" href="./">🏠 الرئيسية</a>
        </div>`;
      $('#v-game').classList.add('hidden'); $('#v-win').classList.remove('hidden');
      $('#again').onclick = () => { cfg.count = G.teams.length; start(); };
      $('#toSetup').onclick = () => $('#restartBtn').click();
    }, 1600);
  }

  /* ---------- لوحة المفاتيح وأزرار عامة ---------- */
  addEventListener('keydown', e => {
    if (!G || /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (G.phase === 'question' && G.q) {
      if (G.q.done && (e.code === 'Space' || e.key === 'Enter')) { e.preventDefault(); return afterQuestion(); }
      if (G.q.m && /^[1-4]$/.test(e.key) && +e.key <= G.q.m.options.length) return pickOpt(+e.key - 1);
      if (!G.q.m && e.code === 'Space') { e.preventDefault(); return reveal(); }
      return;
    }
    if (e.code === 'Space' || e.key === 'Enter') { e.preventDefault(); mainAction(); }
  });
  const mb = $('#muteBtn'); const paint = () => mb.textContent = Sfx.muted ? '🔇' : '🔊';
  paint(); mb.onclick = () => { Sfx.toggle(); paint(); };
  $('#fsBtn').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();

  /* استعادة اللعبة بعد تحديث الصفحة */
  try {
    const s = JSON.parse(sessionStorage.getItem('ag_race_state') || 'null');
    if (s && s.teams && s.phase !== 'won') {
      G = s; if (G.phase === 'question' || G.phase === 'moving') { G.phase = G.phase === 'moving' ? 'result' : 'choose'; }
      boot(); toast('رجعنا للعبة من حيث توقفت 👌');
    }
  } catch (e) {}
})();
