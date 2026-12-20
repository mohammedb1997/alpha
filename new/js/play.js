/* ألفا جيمنج — شاشة اللاعب (الجوال) */
(function () {
  const { $, esc, toast, Sfx, confetti, AVATARS, Hex } = AG;
  const view = $('#view');
  const pid = Net.playerId();
  const P = {
    code: new URLSearchParams(location.search).get('room') || '',
    name: localStorage.getItem('ag_name') || '',
    avatar: localStorage.getItem('ag_avatar') || AG.pick(AVATARS),
    team: null, net: null, s: null, editing: true, endsAt: 0, lastKey: '', buzzedAt: 0, picked: null
  };

  function overlay(text, sub) {
    $('#overlay').classList.toggle('hidden', !text);
    if (text) { $('#ovText').textContent = text; $('#ovSub').textContent = sub || ''; }
  }
  const vib = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
  const meInRoster = () => P.s && P.s.roster.find(r => r.pid === pid);

  /* ---------------- إدخال الرمز ---------------- */
  function codeScreen(err) {
    P.lastKey = 'code';
    view.innerHTML = `<div class="center">
      <div class="big-e">🎮</div>
      <h2>ادخل رمز الغرفة</h2>
      <p class="muted">تجده على الشاشة الكبيرة، أو امسح الـ QR بالكاميرا</p>
      <input class="input code-input ${err ? 'shake' : ''}" id="codeIn" inputmode="numeric" maxlength="4" placeholder="••••" value="${esc(P.code)}" autocomplete="off">
      ${err ? `<div class="status lose">${esc(err)}</div>` : ''}
      <button class="btn big block" id="goBtn">دخول ←</button>
    </div>`;
    const inp = $('#codeIn'); inp.focus();
    inp.addEventListener('input', () => { inp.value = inp.value.replace(/\D/g, '').slice(0, 4); if (inp.value.length === 4) go(); });
    $('#goBtn').onclick = go;
    function go() { const c = inp.value.trim(); if (c.length !== 4) { inp.classList.remove('shake'); void inp.offsetWidth; inp.classList.add('shake'); return; } P.code = c; connect(); }
  }

  /* ---------------- الاتصال ---------------- */
  async function connect() {
    Net.keepAwake(true);
    overlay('جاري الدخول للغرفة ' + P.code, 'تأكد أنك على نفس شبكة الواي فاي');
    { const u = new URLSearchParams(location.search); u.set('room', P.code); history.replaceState(null, '', '?' + u); }
    if (P.net) P.net.close();
    P.net = await Net.join(P.code, pid, {
      onOpen() { overlay(null); if (!P.editing && P.name) hello(); },
      onMsg,
      onNoRoom() { overlay(null); P.net = null; codeScreen('ما لقينا غرفة بهذا الرمز 🤔'); },
      onClose() { overlay('انقطع الاتصال…', 'نحاول نرجعك تلقائياً'); },
      onHostGone() { overlay('شاشة المضيف غير متصلة', 'بننتظرها ترجع…'); }
    });
  }
  function hello() { P.net && P.net.send({ t: 'hello', name: P.name, team: P.team, avatar: P.avatar }); }

  function onMsg(m) {
    if (m.t === 'kicked') { P.net.close(); P.net = null; overlay(null); view.innerHTML = `<div class="center"><div class="big-e">👋</div><h2>تم إخراجك من الغرفة</h2><a class="btn" href="play.html">رجوع</a></div>`; return; }
    if (m.t !== 'state') return;
    const prev = P.s; P.s = m.s;
    const me = meInRoster();
    if (me) { P.team = me.team; if (!prev && P.name) P.editing = false; }
    // تحديث المؤقتات
    if (P.s.quiz && P.s.phase === 'question') P.endsAt = Date.now() + P.s.quiz.endsIn;
    if (P.s.hex && P.s.hex.ansEndsIn != null) P.endsAt = Date.now() + P.s.hex.ansEndsIn;
    if (P.s.live && P.s.phase === 'question') P.endsAt = Date.now() + P.s.live.endsIn;
    // أصوات وتنبيهات عند تغيّر الحالة
    if (prev) {
      if ((P.s.phase === 'question' || P.s.phase === 'ready') && !['question', 'ready'].includes(prev.phase)) { vib(80); P.picked = null; P.buzzedAt = 0; }
      if (P.s.hex && P.s.hex.buzz && !(prev.hex && prev.hex.buzz)) { P.buzzedAt = 0; if (P.s.hex.buzz.pid === pid) { Sfx.ok(); vib([60, 40, 160]); } else Sfx.bad(); }
      if (P.s.phase === 'reveal' && prev.phase !== 'reveal' && P.s.game === 'live') { const st = P.s.standing && P.s.standing[pid]; if (st && st.gain) { Sfx.ok(); vib([50, 30, 50]); } else { Sfx.bad(); vib(300); } }
      else if (P.s.phase === 'reveal' && prev.phase !== 'reveal' && P.s.quiz) { const r = P.s.quiz.results[pid]; if (r && r.pts) { Sfx.ok(); vib([50, 30, 50]); } else { Sfx.bad(); vib(300); } }
      if (P.s.phase === 'end' && prev.phase !== 'end') { const st = P.s.standing && P.s.standing[pid]; if ((P.s.final && P.s.final.winner === P.team) || (st && st.rank && st.rank <= 3 && st.score > 0)) { confetti(4000); Sfx.win(); } }
    }
    render();
  }

  /* ---------------- العرض ---------------- */
  function setTeamLook() {
    const me = meInRoster();
    const t = P.s && (P.s.game === 'live' ? (me && me.color ? { color: me.color } : null) : (P.team != null && P.s.teams[P.team]));
    document.body.classList.toggle('teamed', !!t);
    if (t) document.body.style.setProperty('--tc', t.color);
    $('#meTag').classList.toggle('hidden', !me || P.editing);
    if (me) $('#meTag').innerHTML = `<span class="av">${esc(P.avatar)}</span>${esc(P.name)}${P.s.game === 'live' && P.s.scores ? `<span class="star">⭐ ${P.s.scores[pid] || 0}</span>` : ''}`;
  }

  function render() {
    const s = P.s; if (!s) return;
    setTeamLook();
    if (P.editing || !meInRoster()) return profile();
    if (s.game === 'live') return live();
    if (s.phase === 'setup' || s.phase === 'lobby') return lobby();
    if (s.phase === 'end') return end();
    if (s.game === 'letters') return letters();
    if (s.game === 'quiz') return quiz();
  }

  /* -- الملف الشخصي واختيار الفريق -- */
  function profile() {
    const s = P.s;
    if (P.lastKey !== 'profile') {
      P.lastKey = 'profile';
      if (P.team == null || P.team >= s.teams.length) P.team = null;
      const solo = s.game === 'live';
      view.innerHTML = `<div class="center" style="justify-content:flex-start">
        <h2>أهلاً بك! 👋</h2>
        <div class="field"><label>اسمك</label><input class="input" id="nameIn" maxlength="20" placeholder="اكتب اسمك" value="${esc(P.name)}"></div>
        <div class="field"><label>اختر شخصيتك</label><div class="avatars" id="avs">${AVATARS.map(a => `<button class="${a === P.avatar ? 'on' : ''}">${a}</button>`).join('')}</div></div>
        ${solo ? (s.title ? `<div class="status">🎯 ${esc(s.title)}</div>` : '') : '<div class="field"><label>اختر فريقك</label><div class="team-pick" id="teams"></div></div>'}
        <button class="btn big block lime" id="readyBtn">✅ جاهز!</button>
      </div>`;
      $('#avs').onclick = e => { const b = e.target.closest('button'); if (!b) return; P.avatar = b.textContent; [...$('#avs').children].forEach(x => x.classList.toggle('on', x === b)); Sfx.click(); };
      if (!solo) $('#teams').onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; P.team = +b.dataset.t; Sfx.click(); vib(20); paintTeams(); setTeamLook(); };
      $('#readyBtn').onclick = () => {
        const n = $('#nameIn').value.trim();
        if (!n) { $('#nameIn').classList.add('shake'); $('#nameIn').focus(); setTimeout(() => $('#nameIn').classList.remove('shake'), 400); return; }
        if (!solo && P.team == null) { toast('اختر فريقك أولاً 👇', true); return; }
        P.name = n; localStorage.setItem('ag_name', n); localStorage.setItem('ag_avatar', P.avatar);
        P.editing = false; P.joinedOnce = true; Sfx.join(); vib(40); hello(); P.lastKey = ''; render();
      };
    }
    paintTeams();
  }
  function paintTeams() {
    const s = P.s, el = $('#teams'); if (!el) return;
    el.innerHTML = s.teams.map((t, i) => {
      const n = s.roster.filter(r => r.team === i).length;
      return `<button class="tp ${P.team === i ? 'on' : ''}" style="--tc:${t.color}" data-t="${i}"><span style="font-size:30px">${t.emoji}</span>${esc(t.name)}<span class="cnt">${n} لاعب</span></button>`;
    }).join('');
  }

  /* -- الانتظار -- */
  function lobby() {
    const s = P.s, t = s.teams[P.team];
    const mates = s.roster.filter(r => r.team === P.team);
    P.lastKey = 'lobby';
    view.innerHTML = `<div class="center">
      <div class="team-banner pop"><div class="e">${t.emoji}</div><div class="muted" style="color:#fff;opacity:.85">أنت في فريق</div><h2>${esc(t.name)}</h2>
        <div class="mates">${mates.map(m => `<span>${esc(m.avatar)} ${esc(m.name)}</span>`).join('')}</div></div>
      <div class="status"><span class="dots">بانتظار المضيف يبدأ اللعبة</span></div>
      <p class="muted">${s.game === 'letters' ? '🔤 اللعبة: تحدي الحروف — جهّز إصبعك للبازر!' : '⚡ اللعبة: سباق الأسئلة — كل إجابة سريعة تفرق!'}</p>
      <button class="btn ghost" id="editBtn">✏️ تغيير الاسم أو الفريق</button>
    </div>`;
    $('#editBtn').onclick = () => { P.editing = true; P.lastKey = ''; render(); };
  }

  /* -- تحدي الحروف -- */
  function letters() {
    const s = P.s, h = s.hex; if (!h) return;
    P.lastKey = 'letters';
    const board = () => {
      const eng = Hex(h.cols, h.rows), hw = Math.min(64, (Math.min(innerWidth, 520) - 50) / ((h.cols - 1) * .75 + 1));
      const div = document.createElement('div'); div.className = 'mini-board';
      eng.render(div, h.cells, { hw, teams: s.teams, active: h.active });
      return div.outerHTML;
    };
    if (s.phase !== 'question') {
      view.innerHTML = `<div class="center"><div class="status">👀 المضيف يختار حرفاً…</div>${board()}
        <div class="muted">جهّز نفسك! البازر يفتح أول ما يظهر السؤال</div></div>`;
      return;
    }
    const locked = h.locked.includes(P.team);
    let status = '', canBuzz = false;
    if (h.buzz) {
      if (h.buzz.pid === pid) status = `<div class="status win">🎉 أنت الأسرع! جاوب الحين بصوت عالي</div><div class="count" id="cnt"></div>`;
      else { const bt = s.teams[h.buzz.team]; status = `<div class="status" style="background:${bt.color}">🔔 ${esc(h.buzz.name)} (${bt.emoji} ${esc(bt.name)}) ضغط أولاً</div>`; }
    } else if (locked) status = `<div class="status lose">❌ فريقك جاوب خطأ — انتظر السؤال الجاي</div>`;
    else if (h.buzzOpen) { canBuzz = true; status = `<div class="status">🔥 اضغط البازر إذا تعرف الجواب!</div>`; }
    else status = `<div class="status">⏸️ البازر مغلق</div>`;
    if (h.answer) status += `<div class="status" style="color:var(--lime)">✔️ الإجابة: ${esc(h.answer)}</div>`;
    view.innerHTML = `<div class="center" style="gap:10px">
      <div class="q-letter">${esc(h.letter)}</div>
      <div class="q-small">${esc(h.q || '')}</div>
      <button class="buzzer ${P.buzzedAt && !h.buzz ? 'pressed' : ''}" id="buzzer" ${canBuzz ? '' : 'disabled'}>بازر!</button>
      ${status}</div>`;
    const bz = $('#buzzer');
    const press = e => { e.preventDefault(); if (bz.disabled) return; P.buzzedAt = Date.now(); bz.classList.add('pressed'); bz.disabled = true; vib(50); Sfx.buzz(); P.net.send({ t: 'buzz' }); };
    bz.addEventListener('touchstart', press, { passive: false });
    bz.addEventListener('mousedown', press);
  }

  /* -- سباق الأسئلة -- */
  const SHAPES = ['▲', '◆', '●', '■'];
  function quiz() {
    const s = P.s, z = s.quiz; if (!z) return;
    P.lastKey = 'quiz';
    if (s.phase === 'reveal') {
      const r = z.results[pid], ok = r && r.pts > 0;
      const t = s.teams[P.team];
      view.innerHTML = `<div class="center">
        <div class="big-e pop">${ok ? '🎉' : (r ? '😅' : '⏰')}</div>
        <h2>${ok ? 'إجابة صحيحة!' : (r ? 'إجابة خاطئة' : 'ما لحقت تجاوب')}</h2>
        ${ok ? `<div class="status win">+${r.pts} نقطة</div>` : ''}
        <div class="status">الصحيح: ${SHAPES[z.correct]} ${esc(z.options[z.correct])}</div>
        <div class="team-banner"><div>${t.emoji} ${esc(t.name)}</div><h2>+${z.gains[P.team]}</h2><div>المجموع: ${t.score}</div></div>
        <p class="muted">انظر للشاشة الكبيرة 👀</p></div>`;
      return;
    }
    const answered = z.answered.includes(pid);
    view.innerHTML = `
      <div class="timer-bar"><i id="tbar"></i></div>
      <div style="display:flex;justify-content:space-between;margin-bottom:8px"><span class="pill">سؤال ${z.idx + 1}/${z.total}</span><span class="pill" id="tsec"></span></div>
      <div class="q-small" style="text-align:center;margin-bottom:12px;color:#fff">${esc(z.q)}</div>
      ${answered ? `<div class="center"><div class="big-e pop">${P.picked != null ? SHAPES[P.picked] : '✅'}</div><h2>تم إرسال إجابتك!</h2><p class="muted">بانتظار البقية…</p></div>`
      : `<div class="choices">${z.options.map((o, i) => `<button class="choice o${i}" data-c="${i}"><span class="shape">${SHAPES[i]}</span>${esc(o)}</button>`).join('')}</div>`}`;
    view.querySelectorAll('.choice').forEach(b => b.onclick = () => {
      P.picked = +b.dataset.c; vib(30); Sfx.click(); P.net.send({ t: 'ans', c: P.picked });
      view.querySelectorAll('.choice').forEach(x => { x.disabled = true; x.classList.toggle('picked', x === b); x.classList.toggle('dim', x !== b); });
    });
  }

  /* -- المسابقة المباشرة (فردي) -- */
  const isCode = t => /^[\x20-\x7E]+$/.test(t) && /[A-Za-z]/.test(t);
  function liveHead(z) {
    return `<div class="lv-head"><span class="pill">سؤال ${z.idx + 1} من ${z.total}</span>${z.tag ? `<span class="pill lv-tag">🏷️ ${esc(z.tag)}</span>` : ''}</div>`;
  }
  function liveQ(z) {
    return `<div class="lv-q">${esc(z.q)}${z.code ? `<pre class="lv-code">${esc(z.code)}</pre>` : ''}</div>`;
  }
  function liveOpts(z, mode) {
    return `<div class="choices lv-opts">${z.options.map((o, i) => {
      let cls = '';
      if (mode === 'answered') cls = P.picked === i ? 'picked' : '';
      return `<button class="choice o${i} ${cls}" data-c="${i}" ${mode !== 'open' ? 'disabled' : ''}><span class="shape">${SHAPES[i]}</span><span class="${isCode(o) ? 'lv-mono' : ''}">${esc(o)}</span></button>`;
    }).join('')}</div>`;
  }
  function live() {
    const s = P.s, z = s.live, st = s.standing && s.standing[pid];
    if (s.phase === 'ready' && z) {
      const key = 'live-r' + z.idx; if (P.lastKey === key) return; P.lastKey = key;
      P.readyAt = Date.now() + z.readyIn;
      view.innerHTML = `${liveHead(z)}<div class="center"><div class="lv-ready pop" id="rdy">${Math.max(1, Math.ceil(z.readyIn / 1000))}</div><h2>استعد!</h2><p class="muted">السؤال جاي…</p></div>`;
      return;
    }
    if (s.phase === 'question' && z) {
      const answered = z.answered.includes(pid);
      const key = 'live-q' + z.idx + (answered ? 'a' : ''); if (P.lastKey === key) return; P.lastKey = key;
      view.innerHTML = `
        <div class="timer-bar"><i id="tbar"></i></div>
        ${liveHead(z)}${liveQ(z)}
        ${answered ? `<div class="lv-got pop"><div class="lv-check">✔</div><div>تم استلام إجابتك.. انتظر النتيجة</div></div>` : '<div style="flex:1"></div>'}
        ${liveOpts(z, answered ? 'answered' : 'open')}
        <div class="lv-foot"><span id="tsec" class="pill"></span></div>`;
      view.querySelectorAll('.choice:not([disabled])').forEach(b => b.onclick = () => {
        P.picked = +b.dataset.c; vib(30); Sfx.click(); P.net.send({ t: 'ans', c: P.picked });
        view.querySelectorAll('.choice').forEach(x => { x.disabled = true; x.classList.toggle('picked', x === b); });
      });
      return;
    }
    if (s.phase === 'reveal' && z && st) {
      const key = 'live-v' + z.idx; if (P.lastKey === key) return; P.lastKey = key;
      const ok = st.gain > 0;
      view.innerHTML = `${liveHead(z)}<div class="center" style="justify-content:flex-start;gap:12px">
        <div class="lv-res ${ok ? 'ok' : 'no'} pop">
          <div class="big">${ok ? '🎉' : (st.ans != null ? '✖' : '⏰')}</div>
          <h2>${ok ? 'إجابة صحيحة!' : (st.ans != null ? 'إجابة خاطئة' : 'انتهى الوقت')}</h2>
          ${ok ? `<div class="pts">+${st.gain}</div>${st.streak >= 2 ? `<div>🔥 ${st.streak} إجابات صحيحة متتالية</div>` : ''}` : ''}
        </div>
        ${!ok ? `<div class="lv-correct"><small>الإجابة الصحيحة</small><div class="choice o${z.correct}"><span class="shape">${SHAPES[z.correct]}</span><span class="${isCode(z.options[z.correct]) ? 'lv-mono' : ''}">${esc(z.options[z.correct])}</span></div></div>` : ''}
        ${z.exp ? `<div class="lv-exp">💡 ${esc(z.exp)}</div>` : ''}
        <div class="lv-rank">🏅 أنت في المركز <b>${st.rank}</b> من ${st.of}</div>
        <div class="muted">${st.gap ? `تفصلك <b style="color:#fff">${st.gap.pts}</b> نقطة عن ${esc(st.gap.name)}` : 'أنت في الصدارة! 👑'}</div>
      </div>`;
      return;
    }
    P.lastKey = 'live-' + s.phase;
    if (s.phase === 'board' && st) {
      view.innerHTML = `<div class="center"><div class="big-e">📊</div><div class="team-banner pop"><div>ترتيبك الحالي</div><h2 style="font-size:56px">#${st.rank}</h2><div>${st.score} نقطة · ${st.correct} إجابات صحيحة</div></div>
        <p class="muted">${st.gap ? `تفصلك ${st.gap.pts} نقطة عن ${esc(st.gap.name)} 💪` : 'أنت في الصدارة! 👑'}</p></div>`;
      return;
    }
    if (s.phase === 'end' && st) {
      const top3 = st.rank <= 3 && st.score > 0;
      view.innerHTML = `<div class="center"><div class="big-e pop">${top3 ? ['🥇', '🥈', '🥉'][st.rank - 1] : '👏'}</div>
        <h2>${top3 ? 'مبروك! أنت من الثلاثة الأوائل' : 'انتهت المسابقة'}</h2>
        <div class="team-banner"><div>ترتيبك النهائي</div><h2 style="font-size:56px">#${st.rank} <small style="font-size:20px">من ${st.of}</small></h2><div>${st.score} نقطة · ${st.correct} إجابات صحيحة</div></div>
        ${(s.top || []).map((t, i) => `<div class="tp">${['🥇', '🥈', '🥉'][i]} ${esc(t.avatar)} ${esc(t.name)}<span class="cnt" style="font-size:18px">${t.score}</span></div>`).join('')}</div>`;
      return;
    }
    view.innerHTML = `<div class="center">
      <div class="team-banner pop"><div class="e">${esc(P.avatar)}</div><h2>${esc(P.name)}</h2><div>✅ أنت داخل المسابقة — شوف اسمك على الشاشة!</div></div>
      ${s.title ? `<div class="status">🎯 ${esc(s.title)}</div>` : ''}
      <div class="status"><span class="dots">بانتظار المدرب يبدأ المسابقة</span></div>
      <button class="btn ghost" id="editBtn">✏️ تغيير الاسم</button></div>`;
    $('#editBtn').onclick = () => { P.editing = true; P.lastKey = ''; render(); };
  }

  /* -- النهاية -- */
  function end() {
    const s = P.s, f = s.final || {}, w = f.winner >= 0 ? s.teams[f.winner] : null, mine = f.winner === P.team;
    P.lastKey = 'end';
    view.innerHTML = `<div class="center">
      <div class="big-e pop">${w ? (mine ? '🏆' : '👏') : '🤝'}</div>
      <h2>${w ? (mine ? 'فاز فريقك! مبروك 🎉' : `فاز ${w.emoji} ${esc(w.name)}`) : 'تعادل!'}</h2>
      ${(f.order || []).map((i, r) => { const t = s.teams[i]; return `<div class="tp ${i === P.team ? 'on' : ''}" style="--tc:${t.color}">${['🥇', '🥈', '🥉', '🎖️'][r]} ${t.emoji} ${esc(t.name)}<span class="cnt" style="font-size:20px">${t.score}</span></div>`; }).join('')}
      <p class="muted">بانتظار المضيف يبدأ جولة جديدة…</p></div>`;
  }

  /* مؤقت مشترك */
  setInterval(() => {
    const s = P.s; if (!s) return;
    const left = Math.max(0, P.endsAt - Date.now());
    if ((s.game === 'quiz' || s.game === 'live') && s.phase === 'question') {
      const z = s.quiz || s.live;
      const bar = $('#tbar'), sec = $('#tsec');
      if (bar) bar.style.width = Math.min(100, left / (z.dur || 20000) * 100) + '%';
      if (sec) sec.textContent = '⏱️ ' + Math.ceil(left / 1000);
    }
    const c = $('#cnt'); if (c) c.textContent = Math.ceil(left / 1000);
    const r = $('#rdy'); if (r && P.readyAt) { const n = Math.max(1, Math.ceil((P.readyAt - Date.now()) / 1000)); if (r.textContent != n) { r.textContent = n; r.classList.remove('pop'); void r.offsetWidth; r.classList.add('pop'); vib(20); } }
  }, 150);

  /* البدء */
  if (P.code) connect(); else codeScreen();
})();
