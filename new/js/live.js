/* ألفا جيمنج — المسابقة المباشرة (فردية) : مكتبة مسابقات + محرر + غرفة + أسئلة + ترتيب */
(function () {
  const { $, $$, esc, toast, Sfx, confetti, renderQR, bgShapes, QPicker } = AG;
  bgShapes(['؟', '★', '▲', '◆', '●', '■', '✦', '؟']);

  const SHAPES = ['▲', '◆', '●', '■'];
  const CHIP_COLORS = ['#e0245e', '#1d6fe0', '#1f9d55', '#7a5c2e', '#8e2de2', '#d9480f', '#0b8a8a', '#c2185b'];
  const KEY = 'ag_live_sets';

  const L = {
    sets: load(), selId: localStorage.getItem('ag_live_sel'), edit: null,
    code: null, net: null, players: new Map(), joinN: 0,
    phase: 'lib', set: null, idx: -1, cur: null, lastPlayed: null
  };
  if (!L.sets.find(s => s.id === L.selId)) L.selId = L.sets[0] && L.sets[0].id;

  function load() {
    const samples = JSON.parse(JSON.stringify(window.LIVE_SAMPLES || []));
    let seen = []; try { seen = JSON.parse(localStorage.getItem('ag_live_seen')) || []; } catch (e) {}
    localStorage.setItem('ag_live_seen', JSON.stringify(samples.map(x => x.id)));
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (Array.isArray(s)) { samples.forEach(x => { if (!seen.includes(x.id) && !s.find(y => y.id === x.id)) s.push(x); }); return s; }
    } catch (e) {}
    return samples;
  }
  function save() { localStorage.setItem(KEY, JSON.stringify(L.sets)); localStorage.setItem('ag_live_sel', L.selId || ''); }
  const uid = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  function view(v) { $$('.view').forEach(x => x.classList.toggle('on', x.id === 'v-' + v)); }
  function setPhase(p) { L.phase = p; $('#endBtn').classList.toggle('hidden', !['ready', 'question', 'reveal', 'board'].includes(p)); broadcast(); }

  /* ====================== المكتبة ====================== */
  function renderLib() {
    view('lib'); setPhase('lib');
    $('#v-lib').innerHTML = `<div class="lib">
      <div class="ctrl-ic">🎮</div>
      <h1>المسابقة المباشرة</h1>
      <p class="sub">${L.lastPlayed ? 'انتهت المسابقة السابقة.. ابدأ مسابقة جديدة' : 'اختر مسابقة، اعرض الكود، وخلّ المشاركين يدخلون من جوالاتهم'}</p>
      ${L.sets.map(s => `<div class="set ${s.id === L.selId ? 'on' : ''}" data-id="${s.id}">
        <span class="radio"></span>
        <div><div class="t">${esc(s.title)}</div><div class="d">${esc(s.sub || '')} · ${s.questions.length} سؤال · ${s.time || 20} ثانية</div></div>
        <div class="acts"><button data-act="edit" title="تعديل">✏️</button><button data-act="dup" title="نسخ">📄</button><button data-act="export" title="تصدير">⬇️</button><button data-act="del" title="حذف">🗑️</button></div>
      </div>`).join('') || '<p class="muted">لا توجد مسابقات — أنشئ واحدة جديدة</p>'}
      <div class="lib-actions">
        <button class="btn big lime" id="goLobby" ${L.selId ? '' : 'disabled'}>▶️ افتح المسابقة</button>
        <button class="btn cyan" id="newSet">➕ مسابقة جديدة</button>
        <button class="btn ghost" id="randSet">🎲 عشوائية من بنك الأسئلة</button>
        <button class="btn ghost" id="impSet">⬆️ استيراد</button>
      </div>
      ${L.code ? `<p class="muted" style="margin-top:14px">الغرفة ${L.code} ما زالت مفتوحة — ${[...L.players.values()].filter(p => p.online).length} مشارك متصل</p>` : ''}
    </div>`;
  }
  $('#v-lib').addEventListener('click', e => {
    const setEl = e.target.closest('.set'), act = e.target.closest('[data-act]');
    if (act && setEl) {
      const s = L.sets.find(x => x.id === setEl.dataset.id), a = act.dataset.act;
      if (a === 'edit') openEditor(s);
      if (a === 'dup') { const c = JSON.parse(JSON.stringify(s)); c.id = uid(); c.title += ' (نسخة)'; L.sets.splice(L.sets.indexOf(s) + 1, 0, c); save(); renderLib(); }
      if (a === 'export') download(s.title + '.json', JSON.stringify(s, null, 2));
      if (a === 'del' && confirm('حذف «' + s.title + '»؟')) { L.sets = L.sets.filter(x => x !== s); if (L.selId === s.id) L.selId = L.sets[0] && L.sets[0].id; save(); renderLib(); }
      return;
    }
    if (setEl) { L.selId = setEl.dataset.id; save(); Sfx.click(); renderLib(); return; }
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'goLobby') openLobby(L.sets.find(s => s.id === L.selId));
    if (b.id === 'newSet') openEditor({ id: uid(), title: 'مسابقة جديدة', sub: '', time: 20, questions: [blankQ()] }, true);
    if (b.id === 'randSet') openLobby(randomSet());
    if (b.id === 'impSet') importFile();
  });

  function randomSet() {
    const pk = QPicker({}), qs = [];
    for (let i = 0; i < 10; i++) { const q = pk.any(), m = pk.mcq(q); qs.push({ q: q.q, o: m.options, c: m.correct }); }
    return { id: 'random', title: 'مسابقة عشوائية', sub: 'من بنك أسئلة تحدي الحروف', time: 20, questions: qs };
  }
  function download(name, text) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click();
  }
  function importFile() {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = () => {
      const f = inp.files[0]; if (!f) return;
      f.text().then(t => {
        let d = JSON.parse(t); d = Array.isArray(d) ? d : [d];
        let n = 0;
        d.forEach(s => { if (s && s.title && Array.isArray(s.questions)) { s.id = uid(); L.sets.push(clean(s)); n++; } });
        save(); renderLib(); toast(n ? `تم استيراد ${n} مسابقة ✅` : 'الملف غير صالح', !n);
      }).catch(() => toast('الملف غير صالح', true));
    };
    inp.click();
  }
  function clean(s) {
    s.time = +s.time || 20;
    s.questions = s.questions.filter(q => q && q.q && Array.isArray(q.o) && q.o.length >= 2)
      .map(q => ({ q: String(q.q), o: q.o.slice(0, 4).map(String), c: Math.min(Math.max(0, +q.c || 0), Math.min(q.o.length, 4) - 1), t: q.t ? +q.t : undefined,
        tag: q.tag ? String(q.tag) : undefined, code: q.code ? String(q.code) : undefined, exp: q.exp ? String(q.exp) : undefined }));
    return s;
  }

  /* ====================== المحرر ====================== */
  const blankQ = () => ({ q: '', o: ['', '', '', ''], c: 0 });
  function openEditor(s, isNew) {
    L.edit = { set: JSON.parse(JSON.stringify(s)), isNew };
    view('edit'); renderEditor();
  }
  function renderEditor() {
    const s = L.edit.set;
    $('#v-edit').innerHTML = `<div class="ed">
      <h2 style="margin:0 0 12px">✏️ تعديل المسابقة</h2>
      <div class="ed-head">
        <div class="field"><label>عنوان المسابقة</label><input class="input" data-f="title" value="${esc(s.title)}"></div>
        <div class="field"><label>وصف مختصر</label><input class="input" data-f="sub" value="${esc(s.sub || '')}" placeholder="مثال: دورة تطوير تطبيقات الويب"></div>
        <div class="field"><label>وقت السؤال (ثانية)</label><input class="input" data-f="time" type="number" min="5" max="120" value="${s.time || 20}"></div>
      </div>
      <div id="qList">${s.questions.map((q, i) => qEditor(q, i)).join('')}</div>
      <details class="card" style="margin-top:10px"><summary style="cursor:pointer;font-weight:900">📋 إضافة أسئلة بسرعة (لصق نص)</summary>
        <p class="muted">اكتب كل سؤال في سطر، وتحته الخيارات: ابدأ الإجابة الصحيحة بـ <b>*</b> والخاطئة بـ <b>-</b>. افصل بين الأسئلة بسطر فارغ. اختياري: <b>#</b> للموضوع، <b>&gt;</b> لسطر كود، <b>💡</b> للشرح.</p>
        <textarea class="input" id="bulk" placeholder="# جغرافيا&#10;ما عاصمة السعودية؟&#10;* الرياض&#10;- جدة&#10;- الدمام&#10;- مكة&#10;&#10;كم عدد أيام الأسبوع؟&#10;- 5&#10;* 7&#10;- 6&#10;💡 الأسبوع سبعة أيام"></textarea>
        <button class="btn sm cyan" id="bulkAdd" style="margin-top:10px">➕ أضف الأسئلة</button>
      </details>
      <div class="ed-bar">
        <button class="btn sm ghost" id="addQ">➕ سؤال جديد</button>
        <button class="btn lime" id="saveSet">💾 حفظ</button>
        <button class="btn ghost" id="cancelEd">إلغاء</button>
      </div>
    </div>`;
  }
  function qEditor(q, i) {
    return `<div class="qe" data-i="${i}">
      <div class="qe-top"><span class="n">${i + 1}</span><span class="sp"></span>
        <select data-qt title="وقت هذا السؤال"><option value="">⏱️ الوقت الافتراضي</option>${[10, 15, 20, 30, 45, 60].map(t => `<option value="${t}" ${q.t === t ? 'selected' : ''}>${t} ث</option>`).join('')}</select>
        <button data-mv="-1" title="لأعلى">⬆️</button><button data-mv="1" title="لأسفل">⬇️</button><button data-rm title="حذف">🗑️</button></div>
      <input class="input" data-q value="${esc(q.q)}" placeholder="اكتب السؤال هنا…">
      <div style="display:grid;grid-template-columns:1fr 2fr;gap:8px;margin-top:8px">
        <input class="input" data-tag value="${esc(q.tag || '')}" placeholder="🏷️ الموضوع (اختياري)" style="font-size:15px;padding:9px 12px">
        <input class="input" data-code value="${esc(q.code || '')}" placeholder="</> كود يظهر مع السؤال (اختياري)" dir="ltr" style="font-size:15px;padding:9px 12px;font-family:monospace">
      </div>
      <input class="input" data-exp value="${esc(q.exp || '')}" placeholder="💡 شرح يظهر بعد الإجابة (اختياري)" style="font-size:15px;padding:9px 12px;margin-top:8px">
      <div class="opts-ed">${[0, 1, 2, 3].map(k => `<label class="oe c${k}"><span>${SHAPES[k]}</span><input type="text" data-o="${k}" value="${esc(q.o[k] || '')}" placeholder="${k < 2 ? 'خيار' : 'خيار (اختياري)'}"><input type="radio" name="c${i}" data-c="${k}" ${q.c === k ? 'checked' : ''} title="الإجابة الصحيحة"></label>`).join('')}</div>
    </div>`;
  }
  function readEditor() {
    const s = L.edit.set;
    $$('#v-edit [data-f]').forEach(x => s[x.dataset.f] = x.dataset.f === 'time' ? (+x.value || 20) : x.value.trim());
    s.questions = $$('#qList .qe').map(el => ({
      q: $('[data-q]', el).value.trim(),
      o: $$('[data-o]', el).map(x => x.value.trim()),
      c: +($('[data-c]:checked', el) || { dataset: { c: 0 } }).dataset.c,
      t: +$('[data-qt]', el).value || undefined,
      tag: $('[data-tag]', el).value.trim() || undefined,
      code: $('[data-code]', el).value.trim() || undefined,
      exp: $('[data-exp]', el).value.trim() || undefined
    }));
  }
  $('#v-edit').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const s = L.edit.set;
    if (b.id === 'addQ') { readEditor(); s.questions.push(blankQ()); renderEditor(); $$('#qList [data-q]').pop().focus(); }
    else if (b.id === 'cancelEd') renderLib();
    else if (b.id === 'bulkAdd') {
      readEditor(); const add = parseBulk($('#bulk').value);
      if (!add.length) { toast('ما قدرنا نقرأ أي سؤال — راجع الصيغة', true); return; }
      s.questions = s.questions.filter(q => q.q || q.o.some(Boolean)).concat(add); renderEditor(); toast(`تمت إضافة ${add.length} سؤال ✅`);
    } else if (b.id === 'saveSet') {
      readEditor();
      const bad = s.questions.findIndex(q => !q.q || q.o.filter(Boolean).length < 2 || !q.o[q.c]);
      if (!s.title) { toast('اكتب عنوان المسابقة', true); return; }
      if (bad >= 0) { toast(`السؤال ${bad + 1}: يحتاج نص، وخيارين على الأقل، والإجابة الصحيحة غير فارغة`, true); return; }
      s.questions = s.questions.map(q => { const keep = q.o.map((t, k) => [t, k]).filter(([t]) => t); return { q: q.q, o: keep.map(x => x[0]), c: keep.findIndex(x => x[1] === q.c), t: q.t, tag: q.tag, code: q.code, exp: q.exp }; });
      const i = L.sets.findIndex(x => x.id === s.id);
      if (i >= 0) L.sets[i] = s; else L.sets.push(s);
      L.selId = s.id; save(); toast('تم الحفظ ✅'); renderLib();
    } else {
      const el = b.closest('.qe'); if (!el) return;
      readEditor(); const i = +el.dataset.i;
      if (b.hasAttribute('data-rm')) { s.questions.splice(i, 1); if (!s.questions.length) s.questions.push(blankQ()); }
      if (b.dataset.mv) { const j = i + +b.dataset.mv; if (j >= 0 && j < s.questions.length) [s.questions[i], s.questions[j]] = [s.questions[j], s.questions[i]]; }
      renderEditor();
    }
  });
  function parseBulk(text) {
    return text.replace(/\r/g, '').split(/\n\s*\n/).map(block => {
      let lines = block.split('\n').map(x => x.trim()).filter(Boolean);
      const extra = {};
      lines = lines.filter(l => {
        if (/^#/.test(l)) { extra.tag = l.replace(/^#+\s*/, ''); return false; }
        if (/^>/.test(l)) { extra.code = (extra.code ? extra.code + '\n' : '') + l.replace(/^>\s?/, ''); return false; }
        if (/^(💡|!)/.test(l)) { extra.exp = l.replace(/^(💡|!)\s*/, ''); return false; }
        return true;
      });
      if (lines.length < 3) return null;
      const q = lines[0].replace(/^(\d+[.)-]|س\s*\d*\s*[:.)-])\s*/, '');
      const o = [], cands = lines.slice(1, 5); let c = -1;
      cands.forEach(l => { const ok = /^[*✓✔+]/.test(l); const t = l.replace(/^[*✓✔+\-•–]\s*/, '').replace(/\s*\((صح|صحيح)\)\s*$/, ''); if (ok || /\((صح|صحيح)\)\s*$/.test(l)) c = o.length; o.push(t); });
      return c >= 0 && o.length >= 2 ? Object.assign({ q, o, c }, extra) : null;
    }).filter(Boolean);
  }

  /* ====================== الغرفة ====================== */
  async function ensureRoom() {
    if (L.net) return;
    const prev = Net.savedRoom('live');
    L.code = prev || Net.newCode(); Net.saveRoom('live', L.code); Net.keepAwake(true);
    L.net = await Net.host(L.code, {
      onReady() { const b = $('#netBadge'); b.classList.remove('hidden'); b.textContent = L.net && L.net.mode === 'lan' ? '📶 شبكة محلية' : '🌐 متصل'; },
      onError(msg, kind) {
        if (/استعادة/.test(msg)) return;
        if (kind === 'taken') { L.net.close(); L.net = null; Net.saveRoom('live', ''); ensureRoom().then(() => L.phase === 'lobby' && renderLobby()); return; }
        toast(msg, true);
      },
      onJoin(pid) { const p = L.players.get(pid); if (p) { p.online = true; refresh(); } send(pid); },
      onLeave(pid) { const p = L.players.get(pid); if (p) { p.online = false; refresh(); } },
      onMsg
    }, { reclaim: !!prev });
    L.url = await Net.joinUrl(L.code);
  }
  function onMsg(pid, m) {
    let p = L.players.get(pid);
    if (m.t === 'hello') {
      const isNew = !p;
      p = Object.assign(p || { pid, score: 0, streak: 0, correct: 0, color: CHIP_COLORS[L.joinN % CHIP_COLORS.length], shape: SHAPES[L.joinN++ % 4] },
        { name: String(m.name || '').trim().slice(0, 20) || 'مشارك', avatar: String(m.avatar || '😎').slice(0, 4), online: true });
      L.players.set(pid, p); if (isNew) Sfx.join(); refresh(); broadcast(); return;
    }
    if (!p) return;
    if (m.t === 'ans') answer(p, m.c);
  }
  function refresh() { if (L.phase === 'lobby') renderLobby(); else if (L.phase === 'question') renderQuestion(); }

  async function openLobby(set) {
    if (!set || !set.questions.length) { toast('المسابقة بدون أسئلة', true); return; }
    L.set = set;
    await ensureRoom();
    view('lobby'); setPhase('lobby'); renderLobby();
  }
  function renderLobby() {
    const ps = [...L.players.values()];
    const box = $('#v-lobby');
    if (!box.querySelector('.qr-card')) {
      box.innerHTML = `<div class="lobby">
        <div class="lobby-main">
          <h1 id="lbTitle"></h1><div class="sub" id="lbSub"></div>
          <div class="counter"><b id="lbCount">0</b> مشارك دخل المسابقة</div>
          <div class="chips-wrap" id="lbChips"></div>
          <div class="waiting" id="lbWait"><div>في انتظار المشاركين</div><div class="dots"><span></span><span></span><span></span></div></div>
          <div class="start-row"><button class="btn big" id="startLive">🚀 ابدأ المسابقة</button><button class="btn ghost" id="backLib">↩️ المسابقات</button></div>
        </div>
        <div class="qr-card"><div class="h">📱 امسح الباركود للدخول</div><div class="qr" id="lbQr"></div>
          <div class="or">أو افتح الرابط واكتب الرمز</div><div class="url">${esc(L.url.replace(/^https?:\/\//, '').replace(/\?.*$/, ''))}</div>
          <div class="code-boxes">${L.code.split('').map(d => `<span>${d}</span>`).join('')}</div></div>
      </div>`;
      renderQR($('#lbQr'), L.url, 300);
      $('#startLive').onclick = startQuiz;
      $('#backLib').onclick = renderLib;
      $('#lbChips').onclick = e => {
        const c = e.target.closest('[data-pid]'); if (!c) return;
        const p = L.players.get(c.dataset.pid);
        if (p && confirm('إخراج «' + p.name + '» من المسابقة؟')) { L.net.send(p.pid, { t: 'kicked' }); L.net.kick && setTimeout(() => L.net.kick(p.pid), 300); L.players.delete(p.pid); renderLobby(); broadcast(); }
      };
    }
    $('#lbTitle').textContent = L.set.title;
    $('#lbSub').textContent = `${L.set.sub ? L.set.sub + ' · ' : ''}${L.set.questions.length} أسئلة`;
    $('#lbCount').textContent = ps.length;
    $('#lbWait').classList.toggle('hidden', ps.length > 0);
    $('#lbChips').innerHTML = ps.map(p => `<span class="pchip ${p.online ? '' : 'off'}" style="--pc:${p.color}" data-pid="${p.pid}"><span class="shape">${p.shape}</span>${esc(p.avatar)} ${esc(p.name)}</span>`).join('');
    $('#startLive').disabled = !ps.some(p => p.online);
  }

  /* ====================== الأسئلة ====================== */
  let timer;
  function startQuiz() {
    L.players.forEach(p => { p.score = 0; p.streak = 0; p.correct = 0; p.rank = null; p.prevRank = null; p.gain = 0; });
    L.idx = -1; Sfx.start(); view('play'); nextQ();
  }
  function nextQ() {
    L.idx++;
    if (L.idx >= L.set.questions.length) return finish();
    const q = L.set.questions[L.idx], dur = (q.t || L.set.time || 20) * 1000;
    const READY = 3000;
    L.cur = { q, dur, readyEnds: Date.now() + READY, ends: Date.now() + READY + dur, answers: {} };
    setPhase('ready'); renderReady();
    clearInterval(timer); let last, lastR;
    timer = setInterval(() => {
      const r = Math.ceil((L.cur.readyEnds - Date.now()) / 1000), el = $('#readyN');
      if (r !== lastR) { lastR = r; if (el && r > 0) { el.textContent = r; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); } if (r > 0) Sfx.tick(); }
      if (r <= 0) { clearInterval(timer); startAnswering(); }
    }, 100);
  }
  function renderReady() {
    const z = L.cur;
    $('#v-play').innerHTML = `<div class="ready">
      <div class="pill" style="font-size:22px">سؤال ${L.idx + 1} من ${L.set.questions.length}</div>
      ${z.q.tag ? `<div class="tag">🏷️ ${esc(z.q.tag)}</div>` : ''}
      <div class="ready-n pop" id="readyN">3</div><h2>استعدوا!</h2></div>`;
  }
  function startAnswering() {
    const z = L.cur, dur = z.dur;
    z.ends = Date.now() + dur;
    setPhase('question'); renderQuestion(); Sfx.start();
    clearInterval(timer); let last;
    timer = setInterval(() => {
      const left = Math.max(0, L.cur.ends - Date.now()), s = Math.ceil(left / 1000), el = $('#qTimer');
      if (el) { el.style.setProperty('--p', (left / dur * 100) + '%'); el.querySelector('span').textContent = s; }
      if (s !== last) { last = s; if (s > 0 && s <= 5) Sfx.tick(); }
      if (!left) reveal();
    }, 100);
  }
  function answer(p, c) {
    const z = L.cur;
    if (L.phase !== 'question' || z.answers[p.pid] || !(c >= 0 && c < z.q.o.length)) return;
    z.answers[p.pid] = { c, at: Date.now() }; Sfx.click();
    renderQuestion(); broadcast();
    const on = [...L.players.values()].filter(x => x.online);
    if (on.length && on.every(x => z.answers[x.pid])) setTimeout(reveal, 500);
  }
  function renderQuestion() {
    const z = L.cur, n = Object.keys(z.answers).length, on = [...L.players.values()].filter(p => p.online).length;
    $('#v-play').innerHTML = `
      <div class="q-top"><span class="pill" style="font-size:20px">سؤال ${L.idx + 1} من ${L.set.questions.length}</span>
        <div class="q-timer" id="qTimer"><span>${Math.ceil((z.ends - Date.now()) / 1000)}</span></div>
        <span class="pill" style="font-size:20px">📨 ${n} / ${on} إجابة</span></div>
      ${qCard(z.q)}
      <div class="opts">${z.q.o.map((o, i) => `<div class="opt o${i}"><span class="shape">${SHAPES[i]}</span><span class="txt ${isCode(o) ? 'code' : ''}">${esc(o)}</span></div>`).join('')}</div>
      <div class="q-foot"><span class="muted">${esc(L.set.title)}</span><button class="btn sm ghost" id="skip">⏭️ إنهاء الوقت</button></div>`;
    $('#skip').onclick = reveal;
  }
  const isCode = t => /^[\x20-\x7E]+$/.test(t) && /[A-Za-z]/.test(t);
  function qCard(q) {
    return `<div class="q-card">${q.tag ? `<div class="tag">🏷️ ${esc(q.tag)}</div>` : ''}${esc(q.q)}${q.code ? `<pre class="code-block">${esc(q.code)}</pre>` : ''}</div>`;
  }
  function ranks() {
    const arr = [...L.players.values()].sort((a, b) => b.score - a.score || b.correct - a.correct || a.name.localeCompare(b.name, 'ar'));
    arr.forEach((p, i) => p.rank = i + 1);
    return arr;
  }
  function reveal() {
    const z = L.cur; if (L.phase !== 'question') return;
    clearInterval(timer);
    const prev = ranks(); prev.forEach(p => p.prevRank = p.rank);
    L.players.forEach(p => {
      const a = z.answers[p.pid]; p.gain = 0;
      if (a && a.c === z.q.c) {
        p.streak++; p.correct++;
        p.gain = 500 + Math.round(500 * Math.max(0, z.ends - a.at) / z.dur) + Math.min(p.streak - 1, 5) * 100;
        p.score += p.gain;
      } else p.streak = 0;
      if (a) a.pts = p.gain;
    });
    ranks();
    setPhase('reveal'); Sfx.ok();
    const counts = z.q.o.map(() => 0); Object.values(z.answers).forEach(a => counts[a.c]++);
    const tot = Object.keys(z.answers).length;
    const last = L.idx + 1 >= L.set.questions.length;
    $('#v-play').innerHTML = `
      <div class="q-top"><span class="pill" style="font-size:20px">سؤال ${L.idx + 1} من ${L.set.questions.length}</span>
        <span class="pill" style="font-size:20px">✅ أجاب صح ${counts[z.q.c]} من ${tot}</span></div>
      ${qCard(z.q)}
      ${z.q.exp ? `<div class="exp">💡 ${esc(z.q.exp)}</div>` : ''}
      <div class="opts">${z.q.o.map((o, i) => `<div class="opt o${i} ${i === z.q.c ? 'right' : 'dim'}"><div class="bar" style="width:${tot ? counts[i] / tot * 100 : 0}%"></div>
        <span class="shape">${i === z.q.c ? '✔' : SHAPES[i]}</span><span class="txt ${isCode(o) ? 'code' : ''}">${esc(o)}</span><span class="num">${counts[i]}</span></div>`).join('')}</div>
      <div class="q-foot"><span></span><button class="btn big lime" id="toBoard">${last ? '🏆 النتائج النهائية' : '📊 الترتيب'}</button></div>`;
    $('#toBoard').onclick = () => { Sfx.click(); last ? finish() : board(); };
  }
  function board() {
    setPhase('board');
    const arr = ranks().slice(0, 5);
    $('#v-play').innerHTML = `<h2 class="board-title">📊 الترتيب بعد ${L.idx + 1} أسئلة</h2>
      <div class="rank-list">${arr.map((p, i) => {
        const up = p.prevRank && p.prevRank > p.rank ? `<span class="delta">▲${p.prevRank - p.rank}</span>` : '';
        return `<div class="rk" style="animation-delay:${i * .1}s"><span class="pos">${p.rank}</span><span>${esc(p.avatar)} ${esc(p.name)}</span>${up}
          ${p.streak >= 2 ? `<span class="streak">🔥${p.streak}</span>` : ''}<span class="pts">${p.score}${p.gain ? ` <span class="delta">+${p.gain}</span>` : ''}</span></div>`;
      }).join('') || '<p class="muted" style="text-align:center">لا يوجد مشاركون</p>'}</div>
      <div style="text-align:center;margin-top:20px"><button class="btn big lime" id="nextBtn">السؤال التالي ←</button></div>`;
    $('#nextBtn').onclick = () => { Sfx.click(); nextQ(); };
  }
  function finish() {
    clearInterval(timer);
    const arr = ranks();
    L.lastPlayed = L.set.id;
    setPhase('end');
    const top = arr.slice(0, 3), order = top.length === 3 ? [top[1], top[0], top[2]] : top;
    const H = [220, 160, 120], cols = ['#ffbe0b', '#c0c8dc', '#e08a4c'], med = ['🥇', '🥈', '🥉'];
    $('#v-play').innerHTML = `<div style="text-align:center">
      <h1 class="board-title" style="font-size:56px">🏆 النتائج النهائية</h1>
      <div class="muted" style="font-size:20px">${esc(L.set.title)}</div>
      <div class="podium">${order.map(p => { const r = p.rank - 1; return `<div class="pod" style="animation-delay:${(2 - r) * .25}s">
        <div class="av">${esc(p.avatar)}</div><div class="nm">${esc(p.name)}</div><div class="sc">${p.score} نقطة · ${p.correct} صح</div>
        <div class="blk" style="height:${H[r]}px;background:${cols[r]};color:#1a0b3d">${med[r]}</div></div>`; }).join('')}</div>
      ${arr.length > 3 ? `<div class="rank-list">${arr.slice(3, 10).map(p => `<div class="rk"><span class="pos">${p.rank}</span><span>${esc(p.avatar)} ${esc(p.name)}</span><span class="pts">${p.score}</span></div>`).join('')}</div>` : ''}
      <div class="lib-actions" style="margin-top:20px">
        <button class="btn big lime" id="again">🔁 إعادة نفس المسابقة</button>
        <button class="btn cyan" id="toLib">🎮 مسابقة أخرى</button>
        <button class="btn ghost" id="csv">⬇️ تصدير النتائج</button>
      </div></div>`;
    $('#again').onclick = () => { view('lobby'); setPhase('lobby'); renderLobby(); };
    $('#toLib').onclick = renderLib;
    $('#csv').onclick = () => {
      const rows = [['الترتيب', 'الاسم', 'النقاط', 'إجابات صحيحة']].concat(arr.map(p => [p.rank, p.name, p.score, p.correct]));
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(x => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' }));
      a.download = 'نتائج-' + L.set.title + '.csv'; a.click();
    };
    Sfx.win(); confetti(5000);
  }

  /* ====================== الحالة للجوالات ====================== */
  function pub() {
    const ph = ['lib', 'edit'].includes(L.phase) ? 'lobby' : L.phase;
    const s = { game: 'live', phase: ph, code: L.code, title: L.set ? L.set.title : '', teams: [],
      roster: [...L.players.values()].map(p => ({ pid: p.pid, name: p.name, avatar: p.avatar, online: p.online, color: p.color })) };
    if (L.cur && ['ready', 'question', 'reveal', 'board'].includes(L.phase)) {
      const z = L.cur, rev = ['reveal', 'board'].includes(L.phase);
      s.live = { idx: L.idx, total: L.set.questions.length, tag: z.q.tag || '', q: z.q.q, code: z.q.code || '', options: z.q.o, dur: z.dur,
        readyIn: Math.max(0, z.readyEnds - Date.now()), endsIn: Math.max(0, z.ends - Date.now()),
        answered: Object.keys(z.answers), correct: rev ? z.q.c : null, exp: rev ? (z.q.exp || '') : '' };
    }
    s.scores = {}; L.players.forEach(p => s.scores[p.pid] = p.score);
    if (['reveal', 'board', 'end'].includes(L.phase)) {
      s.standing = {}; const n = L.players.size, arr = ranks();
      arr.forEach((p, i) => { const up = arr[i - 1]; s.standing[p.pid] = { rank: p.rank, of: n, score: p.score, gain: p.gain, streak: p.streak, correct: p.correct,
        ans: L.cur && L.cur.answers[p.pid] ? L.cur.answers[p.pid].c : null, gap: up ? { name: up.name, pts: up.score - p.score } : null }; });
      if (L.phase === 'end') s.top = ranks().slice(0, 3).map(p => ({ name: p.name, avatar: p.avatar, score: p.score }));
    }
    return s;
  }
  let bq;
  function broadcast() { if (bq) return; bq = true; queueMicrotask(() => { bq = false; L.net && L.net.broadcast({ t: 'state', s: pub() }); }); }
  function send(pid) { L.net && L.net.send(pid, { t: 'state', s: pub() }); }

  /* ====================== أدوات ====================== */
  const mb = $('#muteBtn'), pm = () => mb.textContent = Sfx.muted ? '🔇' : '🔊'; pm(); mb.onclick = () => { Sfx.toggle(); pm(); };
  $('#fsBtn').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {});
  $('#endBtn').onclick = () => { if (confirm('إنهاء المسابقة وإظهار النتائج؟')) finish(); };
  addEventListener('keydown', e => {
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if ((e.key === 'Enter' || e.key === ' ') && L.phase !== 'ready') {
      const b = $('#toBoard') || $('#nextBtn'); if (b) { e.preventDefault(); b.click(); }
    }
  });
  addEventListener('beforeunload', e => { if (L.players.size) { e.preventDefault(); e.returnValue = ''; } });

  // استعادة الغرفة والمشاركين بعد تحديث الصفحة
  try {
    const keep = JSON.parse(sessionStorage.getItem('ag_live_players') || '[]');
    keep.forEach(p => { L.players.set(p.pid, Object.assign(p, { online: false })); L.joinN++; });
  } catch (e) {}
  addEventListener('pagehide', () => { try { sessionStorage.setItem('ag_live_players', JSON.stringify([...L.players.values()])); } catch (e) {} });
  renderLib();
  if (Net.savedRoom('live')) ensureRoom().then(() => { renderLib(); toast('تمت استعادة الغرفة ' + L.code + ' ✅'); });
})();
