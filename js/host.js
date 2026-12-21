/* ألفا جيمنج — منطق شاشة المضيف (هي مصدر الحقيقة لحالة اللعبة) */
(function () {
  const { $, $$, esc, toast, Sfx, confetti, renderQR, bgShapes, TEAM_PRESETS, TEAM_EMOJIS, TEAM_COLORS, CATS, DIFFS, QPicker, Hex } = AG;
  bgShapes();

  const OPTS = {
    size: [[4, '4×4'], [5, '5×5'], [6, '6×6'], [7, '7×7']],
    ansTime: [[10, '10 ث'], [15, '15 ث'], [20, '20 ث'], [30, '30 ث']],
    count: [[5, '5'], [10, '10'], [15, '15'], [20, '20']],
    qTime: [[10, '10 ث'], [20, '20 ث'], [30, '30 ث']],
    qtype: [['mix', '🌈 منوّع'], ['open', '❓ سؤال وجواب'], ['tf', '✅ صح أو خطأ'], ['guess', '🔢 خمّن الرقم'], ['riddle', '🧩 ألغاز'], ['flag', '🏳️ أعلام الدول']],
    diff: [['all', 'الكل'], ['e', 'سهل'], ['m', 'متوسط'], ['h', 'صعب'], ['x', 'خارق 🔥']]
  };
  const saved = JSON.parse(localStorage.getItem('ag_host') || 'null');
  const S = {
    game: new URLSearchParams(location.search).get('game') || (saved && saved.game) || 'letters',
    teams: (saved && saved.teams) || TEAM_PRESETS.slice(0, 2).map(t => ({ ...t })),
    set: Object.assign({ size: 5, ansTime: 15, count: 10, qTime: 20, qtype: 'mix', diff: 'all', cats: [] }, saved && saved.set),
    code: null, net: null, phase: 'setup',
    players: new Map(), // pid -> {pid,name,team,avatar,online}
    hex: null, quiz: null, picker: null, round: 1
  };
  S.set.cats = (S.set.cats || []).filter(c => CATS.includes(c));
  S.teams.forEach(t => { t.score = 0; t.wins = t.wins || 0; });

  const views = ['setup', 'lobby', 'letters', 'quiz', 'end'];
  function show(v) { views.forEach(x => $('#v-' + x).classList.toggle('hidden', x !== v)); }

  /* ====================== الإعداد ====================== */
  function renderSetup() {
    $$('.gp').forEach(b => b.classList.toggle('on', b.dataset.game === S.game));
    $('#optsLetters').classList.toggle('hidden', S.game !== 'letters');
    $('#optsQuiz').classList.toggle('hidden', S.game !== 'quiz');
    $('#teamCount').innerHTML = [2, 3, 4].map(n => `<button class="chip ${S.teams.length === n ? 'on' : ''}" data-n="${n}">${n} فرق</button>`).join('');
    $('#teamsEdit').innerHTML = S.teams.map((t, i) => `
      <div class="team-edit" style="--tc:${t.color}">
        <div class="row">
          <button class="emoji" data-emoji="${i}" title="غيّر الرمز">${t.emoji}</button>
          <input class="input" data-name="${i}" value="${esc(t.name)}" maxlength="16">
        </div>
        <div class="swatches">${TEAM_COLORS.map(c => `<span class="sw ${c === t.color ? 'on' : ''}" style="background:${c}" data-color="${i}" data-c="${c}"></span>`).join('')}</div>
      </div>`).join('');
    $$('[data-opt]').forEach(el => {
      const k = el.dataset.opt;
      el.innerHTML = OPTS[k].map(([v, l]) => `<button class="chip ${S.set[k] === v ? 'on' : ''}" data-v="${v}">${l}</button>`).join('');
    });
    $('#catChips').innerHTML = CATS.map(c => `<button class="chip ${S.set.cats.includes(c) ? 'on' : ''}" data-cat="${c}">${c}</button>`).join('');
  }
  function saveSetup() { localStorage.setItem('ag_host', JSON.stringify({ game: S.game, teams: S.teams.map(({ name, emoji, color }) => ({ name, emoji, color })), set: S.set })); }

  $('#v-setup').addEventListener('click', e => {
    const t = e.target.closest('button,.sw'); if (!t) return;
    Sfx.click();
    if (t.dataset.game) S.game = t.dataset.game;
    else if (t.dataset.n) {
      const n = +t.dataset.n;
      while (S.teams.length < n) { const p = TEAM_PRESETS[S.teams.length]; S.teams.push({ ...p, score: 0, wins: 0 }); }
      S.teams.length = n;
    } else if (t.dataset.emoji) {
      const tm = S.teams[t.dataset.emoji]; tm.emoji = TEAM_EMOJIS[(TEAM_EMOJIS.indexOf(tm.emoji) + 1) % TEAM_EMOJIS.length];
    } else if (t.dataset.color) S.teams[t.dataset.color].color = t.dataset.c;
    else if (t.dataset.cat) { const c = t.dataset.cat, i = S.set.cats.indexOf(c); i < 0 ? S.set.cats.push(c) : S.set.cats.splice(i, 1); }
    else if (t.dataset.v != null) { const k = t.parentElement.dataset.opt; S.set[k] = isNaN(+t.dataset.v) ? t.dataset.v : +t.dataset.v; }
    else if (t.id === 'createBtn') { createRoom(); return; }
    renderSetup(); saveSetup();
  });
  $('#v-setup').addEventListener('input', e => {
    if (e.target.dataset.name != null) { S.teams[e.target.dataset.name].name = e.target.value.trim() || 'فريق'; saveSetup(); }
  });

  /* ====================== الغرفة والاتصال ====================== */
  async function createRoom() {
    S.teams.forEach((t, i) => { if (!t.name) t.name = 'فريق ' + (i + 1); });
    if (!S.code) await openRoom(Net.newCode());
    else { broadcast(); }
    S.phase = 'lobby'; renderLobby(); show('lobby'); broadcast();
  }

  async function openRoom(code, reclaim) {
    S.code = code; Net.saveRoom('host', code); Net.keepAwake(true);
    S.net = await Net.host(code, {
      onReady() { setBadge(true); },
      onError(msg, kind) {
        if (kind === 'taken') { S.net.close(); openRoom(Net.newCode()).then(() => { renderLobby(); }); return; }
        if (/استعادة/.test(msg)) { $('#netBadge').textContent = '⏳ ' + msg; return; }
        setBadge(false); toast(msg, true);
      },
      onJoin(pid) { const p = S.players.get(pid); if (p) { p.online = true; refreshPlayers(); } sendState(pid); },
      onLeave(pid) { const p = S.players.get(pid); if (p) { p.online = false; refreshPlayers(); } },
      onMsg: handleMsg
    }, { reclaim });
    if (!S.net) return;
    const url = await Net.joinUrl(code);
    S.joinUrl = url;
    renderQR($('#bigQr'), url, 330); renderQR($('#miniQr'), url, 46); renderQR($('#modalQr'), url, 420);
    $('#roomCode').textContent = code; $('#roomCodeSm').textContent = code; $('#modalCode').textContent = code;
    $('#joinUrl').textContent = url.replace(/^https?:\/\//, '');
    $('#roomTag').classList.remove('hidden'); $('#menuBtn').classList.remove('hidden');
  }
  function setBadge(ok) {
    const lan = S.net && S.net.mode === 'lan';
    $('#netBadge').textContent = ok ? (lan ? '📶 شبكة محلية' : '🌐 متصل') : '⚠️ غير متصل';
    $('#netBadge').style.background = ok ? 'rgba(46,229,157,.25)' : 'rgba(255,77,109,.35)';
  }

  function handleMsg(pid, m) {
    if (!m || !m.t) return;
    let p = S.players.get(pid);
    if (m.t === 'hello') {
      const name = String(m.name || '').trim().slice(0, 16) || 'لاعب';
      let team = Number.isInteger(m.team) && m.team >= 0 && m.team < S.teams.length ? m.team : (p ? p.team : null);
      if (team == null) team = smallestTeam();
      const isNew = !p;
      p = Object.assign(p || {}, { pid, name, team, avatar: String(m.avatar || '😎').slice(0, 4), online: true });
      S.players.set(pid, p);
      if (isNew) { Sfx.join(); }
      refreshPlayers(); broadcast();
      return;
    }
    if (!p) return;
    if (m.t === 'team' && Number.isInteger(m.team) && m.team >= 0 && m.team < S.teams.length) {
      if (S.phase === 'lobby' || S.phase === 'end') { p.team = m.team; refreshPlayers(); broadcast(); }
    } else if (m.t === 'buzz') onBuzz(p);
    else if (m.t === 'ans') onAnswer(p, m.c);
  }
  function smallestTeam() {
    const c = S.teams.map(() => 0); S.players.forEach(p => { if (p.team < c.length) c[p.team]++; });
    return c.indexOf(Math.min(...c));
  }
  function refreshPlayers() {
    if (S.phase === 'lobby') renderLobby();
    if (S.phase === 'question' && S.game === 'quiz') renderQuiz();
  }

  /* ----- الحالة المرسلة للجوالات ----- */
  function pub() {
    const s = {
      phase: S.phase, game: S.game, code: S.code, round: S.round,
      teams: S.teams.map(t => ({ name: t.name, emoji: t.emoji, color: t.color, score: t.score })),
      roster: [...S.players.values()].map(p => ({ pid: p.pid, name: p.name, team: p.team, avatar: p.avatar, online: p.online }))
    };
    if (S.game === 'letters' && S.hex) {
      const h = S.hex;
      s.hex = { cols: h.cols, rows: h.rows, cells: h.cells, active: h.active, letter: h.active != null ? h.cells[h.active].letter : null,
        q: h.q ? h.q.q : null, buzzOpen: h.buzzOpen, buzz: h.buzz, locked: h.locked, answer: h.showAns && h.q ? h.q.a : null,
        ansEndsIn: h.ansEnds ? Math.max(0, h.ansEnds - Date.now()) : null, winner: h.winner, mode: h.mode };
    }
    if (S.game === 'quiz' && S.quiz) {
      const z = S.quiz;
      s.quiz = { idx: z.idx, total: z.total, dur: S.set.qTime * 1000, q: z.q ? z.q.q : null, options: z.options, endsIn: z.ends ? Math.max(0, z.ends - Date.now()) : 0,
        answered: Object.keys(z.answers), correct: S.phase === 'reveal' ? z.correct : null,
        results: S.phase === 'reveal' ? Object.fromEntries(Object.entries(z.answers).map(([k, v]) => [k, { c: v.c, pts: v.pts }])) : null,
        gains: S.phase === 'reveal' ? z.gains : null };
    }
    if (S.phase === 'end') s.final = S.final;
    return s;
  }
  let bq = false;
  function broadcast() {
    if (bq) return; bq = true;
    queueMicrotask(() => { bq = false; if (S.net) S.net.broadcast({ t: 'state', s: pub() }); });
  }
  function sendState(pid) { if (S.net) S.net.send(pid, { t: 'state', s: pub() }); }

  /* ====================== الانتظار ====================== */
  function renderLobby() {
    $('#lobbyTeams').innerHTML = S.teams.map((t, i) => {
      const ps = [...S.players.values()].filter(p => p.team === i);
      return `<div class="lt" style="--tc:${t.color}">
        <div class="lt-head"><span>${t.emoji}</span><span>${esc(t.name)}</span><span class="cnt">${ps.length}</span></div>
        ${ps.length ? ps.map(p => `<div class="pl pop ${p.online ? '' : 'off'}"><span class="av">${esc(p.avatar)}</span>${esc(p.name)}<button class="x" data-kick="${p.pid}" title="إخراج">✕</button></div>`).join('')
          : '<div class="empty">بانتظار اللاعبين… 👀</div>'}
      </div>`;
    }).join('');
    const n = [...S.players.values()].filter(p => p.online).length;
    $('#startHint').textContent = S.game === 'quiz'
      ? (n ? `${n} لاعب جاهز` : 'سباق الأسئلة يحتاج لاعباً واحداً على الأقل من الجوال')
      : (n ? `${n} لاعب جاهز — البازر يعمل من الجوالات` : 'تقدر تبدأ بدون جوالات: المضيف يمنح الخلية للفريق يدوياً');
    $('#startBtn').disabled = S.game === 'quiz' && !n;
  }
  $('#lobbyTeams').addEventListener('click', e => {
    const k = e.target.closest('[data-kick]'); if (!k) return;
    const pid = k.dataset.kick; S.net && S.net.send(pid, { t: 'kicked' }); S.players.delete(pid); renderLobby(); broadcast();
  });
  $('#backSetup').onclick = () => { S.phase = 'setup'; renderSetup(); show('setup'); broadcast(); };
  $('#startBtn').onclick = () => { Sfx.start(); startGame(); };

  /* ====================== اللعبة ====================== */
  function startGame() {
    const qt = S.set.qtype || 'mix';
    S.picker = QPicker({ diff: S.set.diff, cats: S.set.cats, types: S.game === 'letters' ? null : qt === 'mix' ? ['open', 'riddle', 'fill', 'guess', 'tf', 'flag'] : qt === 'open' ? ['open', 'fill'] : [qt] });
    S.teams.forEach(t => t.score = 0);
    S.final = null;
    if (S.game === 'letters') startLetters(); else startQuiz();
  }

  function scorebar(el, opts) {
    opts = opts || {};
    const max = Math.max(...S.teams.map(t => t.score));
    el.innerHTML = S.teams.map((t, i) => `<div class="sc ${t.score === max && max > 0 ? 'lead' : ''} ${opts.locked && opts.locked.includes(i) ? 'locked' : ''} ${opts.bump === i ? 'bump' : ''}" style="--tc:${t.color}">
      <span>${t.emoji}</span><span>${esc(t.name)}</span><span class="pts">${t.score}</span></div>`).join('');
  }

  /* ---------- تحدي الحروف ---------- */
  function startLetters() {
    const n = S.set.size, hex = Hex(n, n);
    const letters = AG.shuffle(AG.LETTERS).slice(0, n * n);
    while (letters.length < n * n) letters.push(AG.pick(AG.LETTERS));
    S.hex = { cols: n, rows: n, engine: hex, cells: letters.map(l => ({ letter: l, owner: null })), active: null, q: null,
      buzzOpen: false, buzz: null, locked: [], showAns: false, ansEnds: null, winner: null, win: null,
      mode: S.teams.length === 2 ? 'connect' : 'territory' };
    S.phase = 'board'; show('letters'); renderLetters(); broadcast();
  }

  function hexSize() {
    const n = S.hex.cols;
    const availW = Math.min(innerWidth - (innerWidth > 1050 ? 520 : 80), 900), availH = innerHeight - 260;
    return Math.max(48, Math.min(availW / ((n - 1) * .75 + 1), availH / ((n + .5) * .866), 130));
  }

  function renderLetters(bump) {
    const h = S.hex;
    scorebar($('#lScore'), { locked: S.phase === 'question' ? h.locked : null, bump });
    h.engine.render($('#board'), h.cells, { hw: hexSize(), teams: S.teams, active: h.active, win: h.win, onClick: S.phase === 'board' ? openCell : null });
    const fr = $('#boardFrame');
    fr.querySelectorAll('.edge').forEach(x => x.remove());
    if (h.mode === 'connect') {
      fr.insertAdjacentHTML('beforeend', ['l', 'r'].map(c => `<div class="edge ${c}" style="background:${S.teams[0].color}"></div>`).join('') +
        ['t', 'b'].map(c => `<div class="edge ${c}" style="background:${S.teams[1].color}"></div>`).join(''));
      $('#ruleHint').innerHTML = `${S.teams[0].emoji} <b>${esc(S.teams[0].name)}</b> يربط اليمين باليسار &nbsp;•&nbsp; ${S.teams[1].emoji} <b>${esc(S.teams[1].name)}</b> يربط الأعلى بالأسفل`;
    } else {
      $('#ruleHint').innerHTML = 'الفريق صاحب أكبر عدد من الخلايا عند امتلاء اللوحة يفوز 🏆';
    }
    renderQPanel();
  }

  function renderQPanel() {
    const h = S.hex, P = $('#qpanel');
    if (S.phase !== 'question') {
      P.innerHTML = `<div class="idle-hint"><div class="e">👆</div><h3>اختر حرفاً من اللوحة</h3><p class="muted">بعدها يظهر السؤال ويُفتح البازر في جوالات اللاعبين</p></div>`;
      return;
    }
    const cell = h.cells[h.active];
    let buzzHtml;
    if (h.buzz) {
      const t = S.teams[h.buzz.team];
      buzzHtml = `<div class="buzz-box hit" style="--tc:${t.color}"><div>🔔 ضغط البازر أولاً</div><div class="who">${esc(h.buzz.avatar || '')} ${esc(h.buzz.name)}</div><div>${t.emoji} ${esc(t.name)}</div><div class="tm" id="ansTm"></div></div>
        <div class="ctrl"><button class="btn ok" data-a="right">✅ صح</button><button class="btn bad" data-a="wrong">❌ خطأ</button></div>`;
    } else {
      buzzHtml = `<div class="buzz-box"><div class="waiting-buzz">${h.buzzOpen ? '🔔 البازر مفتوح… مين الأسرع؟' : '⏸️ البازر مغلق'}</div>
        ${h.locked.length ? `<div class="muted" style="margin-top:6px">ممنوع هذا السؤال: ${h.locked.map(i => S.teams[i].emoji + ' ' + esc(S.teams[i].name)).join('، ')}</div>` : ''}</div>`;
    }
    P.innerHTML = `
      <div class="letter-big">${cell.letter}</div>
      <div class="qmeta"><span class="pill">${esc(h.q.c)}</span><span class="pill">${DIFFS[h.q.d] || ''}</span></div>
      <div class="qtext">${esc(h.q.q)}</div>
      ${h.showAns ? `<div class="answer">✔️ ${esc(h.q.a)}</div>` : ''}
      ${buzzHtml}
      <div class="ctrl">
        <button class="btn sm ghost" data-a="ans">${h.showAns ? '🙈 إخفاء الإجابة' : '👁️ إظهار الإجابة'}</button>
        <button class="btn sm ghost" data-a="swap">🔄 سؤال آخر</button>
        <button class="btn sm ghost" data-a="cancel">↩️ رجوع للوحة</button>
        <button class="btn sm ghost" data-a="reopen">🔔 فتح البازر للجميع</button>
      </div>
      <div class="muted" style="text-align:center;font-size:14px">أو امنح الخلية مباشرة:</div>
      <div class="award">${S.teams.map((t, i) => `<button class="btn sm" style="--c:${t.color}" data-award="${i}">${t.emoji} ${esc(t.name)}</button>`).join('')}</div>`;
    tickAnswer();
  }

  $('#qpanel').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const h = S.hex; Sfx.click();
    if (b.dataset.award != null) { award(+b.dataset.award); return; }
    switch (b.dataset.a) {
      case 'right': award(h.buzz.team); break;
      case 'wrong': wrongAnswer(); break;
      case 'ans': h.showAns = !h.showAns; renderQPanel(); broadcast(); break;
      case 'swap': h.q = S.picker.byLetter(h.cells[h.active].letter); h.showAns = false; renderQPanel(); broadcast(); break;
      case 'cancel': closeQuestion(); break;
      case 'reopen': h.locked = []; h.buzz = null; h.ansEnds = null; h.buzzOpen = true; renderLetters(); broadcast(); break;
    }
  });

  function openCell(i) {
    const h = S.hex;
    if (h.cells[i].owner != null) return;
    Sfx.click();
    h.active = i; h.q = S.picker.byLetter(h.cells[i].letter); h.buzzOpen = true; h.buzz = null; h.locked = []; h.showAns = false; h.ansEnds = null;
    S.phase = 'question'; renderLetters(); broadcast();
  }

  function onBuzz(p) {
    const h = S.hex;
    if (S.game !== 'letters' || S.phase !== 'question' || !h.buzzOpen || h.buzz || h.locked.includes(p.team)) return;
    h.buzz = { pid: p.pid, name: p.name, team: p.team, avatar: p.avatar };
    h.buzzOpen = false; h.ansEnds = Date.now() + S.set.ansTime * 1000;
    Sfx.buzz(); renderLetters(); broadcast();
  }

  let ansTimer;
  function tickAnswer() {
    clearInterval(ansTimer);
    const h = S.hex;
    if (!h || !h.ansEnds) return;
    let last = null;
    const f = () => {
      const el = $('#ansTm'); if (!el || !h.ansEnds) { clearInterval(ansTimer); return; }
      const s = Math.max(0, Math.ceil((h.ansEnds - Date.now()) / 1000));
      if (s !== last) { last = s; el.textContent = s ? s : '⏰'; if (s && s <= 5) Sfx.tick(); if (!s) { Sfx.bad(); clearInterval(ansTimer); } }
    };
    f(); ansTimer = setInterval(f, 200);
  }

  function wrongAnswer() {
    const h = S.hex;
    Sfx.bad();
    if (h.buzz) h.locked.push(h.buzz.team);
    h.buzz = null; h.ansEnds = null;
    if (h.locked.length >= S.teams.length) { h.buzzOpen = false; h.showAns = true; toast('لا أحد أجاب صح — الخلية تبقى متاحة'); }
    else h.buzzOpen = true;
    renderLetters(); broadcast();
  }

  function award(team) {
    const h = S.hex, i = h.active;
    h.cells[i].owner = team; S.teams[team].score = h.cells.filter(c => c.owner === team).length;
    h.active = null; h.q = null; h.buzz = null; h.buzzOpen = false; h.ansEnds = null; h.locked = []; h.showAns = false;
    S.phase = 'board'; Sfx.ok();
    // فوز؟
    let winner = null;
    if (h.mode === 'connect') {
      const path = h.engine.winPath(h.cells.map(c => c.owner), team);
      if (path) { winner = team; h.win = path; }
    }
    if (winner == null && h.cells.every(c => c.owner != null)) {
      const max = Math.max(...S.teams.map(t => t.score));
      const tops = S.teams.map((t, k) => t.score === max ? k : -1).filter(k => k >= 0);
      winner = tops.length === 1 ? tops[0] : -1;
    }
    renderLetters(team); broadcast();
    if (winner != null) { h.winner = winner; setTimeout(() => endGame(winner), h.win ? 1800 : 600); }
  }

  function closeQuestion() {
    const h = S.hex; h.active = null; h.q = null; h.buzz = null; h.buzzOpen = false; h.ansEnds = null; h.locked = []; h.showAns = false;
    S.phase = 'board'; renderLetters(); broadcast();
  }

  /* ---------- سباق الأسئلة ---------- */
  const SHAPES = ['▲', '◆', '●', '■'];
  let qTimer;
  function startQuiz() {
    S.quiz = { idx: -1, total: S.set.count };
    show('quiz'); nextQuestion();
  }
  function nextQuestion() {
    const z = S.quiz; z.idx++;
    if (z.idx >= z.total) { endGame(); return; }
    z.q = S.picker.any(); Object.assign(z, S.picker.mcq(z.q));
    z.answers = {}; z.gains = null;
    z.start = Date.now(); z.ends = z.start + S.set.qTime * 1000;
    z.members = S.teams.map((_, i) => [...S.players.values()].filter(p => p.team === i && p.online).map(p => p.pid));
    S.phase = 'question'; renderQuiz(); broadcast();
    clearInterval(qTimer); let last;
    qTimer = setInterval(() => {
      const left = Math.max(0, z.ends - Date.now()), s = Math.ceil(left / 1000);
      const el = $('#qTimer'); if (el) { el.style.setProperty('--p', (left / (S.set.qTime * 10)) + '%'); el.querySelector('span').textContent = s; }
      if (s !== last) { last = s; if (s <= 5 && s > 0) Sfx.tick(); }
      if (!left) reveal();
    }, 100);
  }
  function onAnswer(p, c) {
    const z = S.quiz;
    if (S.game !== 'quiz' || S.phase !== 'question' || z.answers[p.pid] || !(c >= 0 && c < 4)) return;
    z.answers[p.pid] = { c, at: Date.now(), team: p.team };
    Sfx.click();
    renderQuiz(); broadcast();
    const online = [...S.players.values()].filter(x => x.online);
    if (online.length && online.every(x => z.answers[x.pid])) setTimeout(reveal, 500);
  }
  function reveal() {
    const z = S.quiz; if (S.phase !== 'question') return;
    clearInterval(qTimer);
    const T = S.set.qTime * 1000;
    Object.values(z.answers).forEach(a => { a.pts = a.c === z.correct ? 500 + Math.round(500 * Math.max(0, z.ends - a.at) / T) : 0; });
    z.gains = S.teams.map((t, i) => {
      const ids = new Set(z.members[i]); Object.entries(z.answers).forEach(([pid, a]) => { if (a.team === i) ids.add(pid); });
      const sum = [...ids].reduce((s, pid) => s + (z.answers[pid] ? z.answers[pid].pts : 0), 0);
      return ids.size ? Math.round(sum / ids.size) : 0;
    });
    z.gains.forEach((g, i) => S.teams[i].score += g);
    S.phase = 'reveal'; Sfx.ok(); renderQuiz(); broadcast();
  }
  function renderQuiz() {
    const z = S.quiz, box = $('#quizBox');
    scorebar($('#qScore'));
    const counts = [0, 0, 0, 0]; Object.values(z.answers).forEach(a => counts[a.c]++);
    const nAns = Object.keys(z.answers).length, nOnline = [...S.players.values()].filter(p => p.online).length;
    const rev = S.phase === 'reveal';
    box.innerHTML = `
      <div class="q-head">
        <span class="pill" style="font-size:18px">سؤال ${z.idx + 1} / ${z.total}</span>
        ${rev ? '<span class="pill" style="font-size:18px">✨ الإجابة الصحيحة</span>' : `<div class="q-timer" id="qTimer"><span>${Math.ceil((z.ends - Date.now()) / 1000)}</span></div>`}
        <span class="pill" style="font-size:18px">${esc(z.q.c)} • ${DIFFS[z.q.d] || ''}</span>
      </div>
      <div class="card q-card"><div class="qtext">${esc(z.q.q)}</div>${z.q.img ? `<img class="q-img" src="${z.q.img}" alt="علم">` : ''}</div>
      <div class="opts">${z.options.map((o, i) => `<div class="opt o${i} ${rev ? (i === z.correct ? 'right' : 'dim') : ''}">
        ${rev ? `<div class="bar" style="width:${nAns ? counts[i] / nAns * 100 : 0}%"></div>` : ''}
        <span class="shape">${SHAPES[i]}</span><span>${esc(o)}</span>${rev ? `<span class="num">${counts[i]}</span>` : ''}</div>`).join('')}</div>
      ${rev ? `<div class="gains">${S.teams.map((t, i) => `<div class="gain" style="--tc:${t.color};animation-delay:${i * .12}s">${t.emoji} ${esc(t.name)} +${z.gains[i]}</div>`).join('')}</div>
        <div class="q-actions"><button class="btn big lime" id="nextQ">${z.idx + 1 >= z.total ? '🏁 النتيجة النهائية' : 'السؤال التالي ←'}</button></div>`
      : `<div class="answered">📨 أجاب ${nAns} من ${nOnline} لاعب</div>
         <div class="q-actions"><button class="btn sm ghost" id="skipQ">⏭️ إنهاء الوقت الآن</button></div>`}`;
    if (rev) $('#nextQ').onclick = () => { Sfx.click(); nextQuestion(); };
    else $('#skipQ').onclick = () => reveal();
  }

  /* ---------- النهاية ---------- */
  function endGame(winner) {
    clearInterval(qTimer); clearInterval(ansTimer);
    const order = S.teams.map((t, i) => ({ ...t, i })).sort((a, b) => b.score - a.score);
    if (winner == null) winner = order.length > 1 && order[0].score === order[1].score ? -1 : order[0].i;
    if (winner >= 0) S.teams[winner].wins++;
    S.final = { winner, order: order.map(o => o.i) };
    S.phase = 'end'; show('end');
    const w = winner >= 0 ? S.teams[winner] : null;
    const heights = [230, 180, 140, 110], medals = ['🥇', '🥈', '🥉', '🎖️'];
    const podiumOrder = order.length >= 3 ? [order[1], order[0], order[2], ...order.slice(3)] : order;
    $('#endBox').innerHTML = `
      <div style="font-size:80px" class="pop">${w ? '🏆' : '🤝'}</div>
      <h1 class="winner-title">${w ? `فاز <span style="color:${w.color}">${w.emoji} ${esc(w.name)}</span>!` : 'تعادل!'}</h1>
      <p class="muted" style="font-size:20px">${S.game === 'letters' && S.hex && S.hex.win ? 'وصلوا طرفي اللوحة 🎯' : 'مبروك للجميع على اللعب الحلو 💜'}</p>
      <div class="podium">${podiumOrder.map(o => { const r = order.indexOf(o); return `<div class="pod" style="--tc:${o.color};min-height:${heights[r] || 100}px;animation-delay:${(3 - r) * .15}s">
        <div class="rank">${medals[r]}</div><div class="e">${o.emoji}</div><div class="n">${esc(o.name)}</div><div class="p">${o.score}</div>
        ${o.wins ? `<div class="muted" style="color:#fff">🏅 ${o.wins} فوز</div>` : ''}</div>`; }).join('')}</div>
      <div class="lobby-actions">
        <button class="btn big lime" id="again">🔁 جولة جديدة</button>
        <button class="btn cyan" id="toLobby">👥 تعديل الفرق</button>
        <button class="btn ghost" id="toSetup">🎮 تغيير اللعبة</button>
      </div>`;
    $('#again').onclick = () => { S.round++; Sfx.start(); startGame(); };
    $('#toLobby').onclick = () => { S.phase = 'lobby'; renderLobby(); show('lobby'); broadcast(); };
    $('#toSetup').onclick = () => { S.phase = 'setup'; renderSetup(); show('setup'); broadcast(); };
    Sfx.win(); confetti(4500); broadcast();
  }

  /* ====================== أدوات عامة ====================== */
  $('#roomTag').onclick = () => $('#qrModal').classList.remove('hidden');
  $('#menuBtn').onclick = () => $('#menuModal').classList.remove('hidden');
  $('#menuModal').addEventListener('click', e => {
    const b = e.target.closest('[data-menu]'); if (!b && e.target.id !== 'menuModal') return;
    $('#menuModal').classList.add('hidden');
    const a = b && b.dataset.menu;
    if (a === 'lobby') { clearInterval(qTimer); clearInterval(ansTimer); S.phase = 'lobby'; renderLobby(); show('lobby'); broadcast(); }
    if (a === 'end' && ['board', 'question', 'reveal'].includes(S.phase)) endGame();
  });
  $('#qrModal').addEventListener('click', e => { if (e.target.id === 'qrModal') e.target.classList.add('hidden'); });
  const mb = $('#muteBtn'); const pm = () => mb.textContent = Sfx.muted ? '🔇' : '🔊'; pm();
  mb.onclick = () => { Sfx.toggle(); pm(); };
  addEventListener('resize', () => { if (S.game === 'letters' && S.hex && $('#v-letters').offsetParent) renderLetters(); });
  addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'Enter' && S.phase === 'reveal') nextQuestion();
    if (S.game === 'letters' && S.phase === 'question' && S.hex.buzz) { if (e.key === '1') award(S.hex.buzz.team); if (e.key === '2') wrongAnswer(); }
  });
  addEventListener('beforeunload', e => { if (S.players.size) { e.preventDefault(); e.returnValue = ''; } });

  // استعادة الغرفة بعد تحديث الصفحة: نفس الرمز ونفس اللاعبين
  try {
    const keep = JSON.parse(sessionStorage.getItem('ag_host_players') || '[]');
    keep.forEach(p => S.players.set(p.pid, Object.assign(p, { online: false })));
  } catch (e) {}
  addEventListener('pagehide', () => { try { sessionStorage.setItem('ag_host_players', JSON.stringify([...S.players.values()])); } catch (e) {} });
  const prevRoom = Net.savedRoom('host');
  renderSetup(); show('setup');
  if (prevRoom) { openRoom(prevRoom, true).then(() => { S.phase = 'lobby'; renderLobby(); show('lobby'); broadcast(); toast('تمت استعادة الغرفة ' + prevRoom + ' ✅'); }); }
})();
