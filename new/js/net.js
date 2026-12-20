/*
 * ألفا جيمنج — طبقة الاتصال
 * وضعان تلقائيان:
 *  - "lan"    : عند التشغيل عبر server.js على نفس الواي فاي (WebSocket، بدون إنترنت)
 *  - "online" : عند فتح الموقع من استضافة عادية (GitHub Pages...) عبر PeerJS
 * مزايا الثبات:
 *  - نبض (ping) كل 4 ثوانٍ: المضيف يكتشف الجوال المنقطع، والجوال يعيد الاتصال تلقائياً
 *  - إعادة اتصال فورية عند رجوع الجوال من الخلفية
 *  - إبقاء شاشة الجوال مضاءة أثناء اللعب (Wake Lock)
 *  - المضيف يستعيد نفس رمز الغرفة بعد تحديث الصفحة
 */
(function () {
  const PEER_PREFIX = 'alphagaming-v2-';
  const PING_MS = 4000, DEAD_MS = 14000;
  const qs = new URLSearchParams(location.search);

  /* خادم PeerJS مخصص (اختياري): ?peer=host:port  — الافتراضي خادم PeerJS العام */
  const PEER_OVERRIDE = qs.get('peer') || '';
  function peerOpts() {
    const o = {
      debug: 0,
      pingInterval: 4000,
      config: { iceServers: [
        { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
        { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
        { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' }
      ] }
    };
    if (PEER_OVERRIDE) {
      const [host, port] = PEER_OVERRIDE.split(':');
      Object.assign(o, { host, port: +port || 443, path: '/', secure: location.protocol === 'https:' && port !== '9000' });
    }
    return o;
  }

  let infoPromise = null;
  function info() {
    if (!infoPromise) {
      infoPromise = (location.protocol.startsWith('http') && !PEER_OVERRIDE
        ? fetch('api/info', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null)
        : Promise.resolve(null)
      ).then(j => (j && j.server === 'alpha-gaming') ? { mode: 'lan', lan: j.lan || [] } : { mode: 'online', lan: [] });
    }
    return infoPromise;
  }

  function wsUrl(q) {
    const base = location.href.replace(/[^/]*([?#].*)?$/, '');
    return base.replace(/^http/, 'ws') + 'ws?' + new URLSearchParams(q);
  }

  /* ================= المضيف ================= */
  async function host(code, h, opt) {
    const { mode } = await info();
    // طبقة النبض فوق أي وسيلة اتصال
    const seen = new Map();
    let api;
    const wrapped = {
      onReady: () => h.onReady && h.onReady(),
      onError: (m, k) => h.onError && h.onError(m, k),
      onJoin: pid => { seen.set(pid, Date.now()); h.onJoin && h.onJoin(pid); },
      onLeave: pid => { if (seen.delete(pid)) h.onLeave && h.onLeave(pid); },
      onMsg: (pid, m) => {
        if (!seen.has(pid)) { seen.set(pid, Date.now()); h.onJoin && h.onJoin(pid); }
        seen.set(pid, Date.now());
        if (m && m.t === '_ping') { api && api.send(pid, { t: '_pong' }); return; }
        h.onMsg && h.onMsg(pid, m);
      }
    };
    api = mode === 'lan' ? hostWS(code, wrapped) : hostPeer(code, wrapped, opt || {});
    if (!api) return null;
    const timer = setInterval(() => {
      const now = Date.now();
      seen.forEach((t, pid) => { if (now - t > DEAD_MS) { api.drop && api.drop(pid); wrapped.onLeave(pid); } });
    }, 2000);
    const close = api.close;
    api.close = () => { clearInterval(timer); close(); };
    return api;
  }

  function hostWS(code, h) {
    let ws, dead = false, retry;
    const api = {
      mode: 'lan',
      send(pid, msg) { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ to: pid, msg })); },
      broadcast(msg) { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ to: '*', msg })); },
      kick(pid) { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ kick: pid })); },
      drop(pid) { this.kick(pid); },
      close() { dead = true; clearTimeout(retry); ws && ws.close(); }
    };
    (function connect() {
      ws = new WebSocket(wsUrl({ room: code, role: 'host' }));
      ws.onmessage = e => {
        const m = JSON.parse(e.data);
        if (m.t === '_ready') { h.onReady(); return; }
        if (!m.from) return;
        if (m.msg.t === '_open') h.onJoin(m.from);
        else if (m.msg.t === '_close') h.onLeave(m.from);
        else h.onMsg(m.from, m.msg);
      };
      ws.onclose = () => { if (!dead) { h.onError('انقطع الاتصال بالسيرفر، جاري إعادة المحاولة…'); retry = setTimeout(connect, 1500); } };
    })();
    return api;
  }

  function hostPeer(code, h, opt) {
    if (!window.Peer) { h.onError('تعذّر تحميل مكتبة الاتصال — تأكد من الإنترنت'); return null; }
    const conns = new Map(); // pid -> conn
    let peer, dead = false, tries = 0;
    const api = {
      mode: 'online',
      send(pid, msg) { const c = conns.get(pid); if (c && c.open) try { c.send(msg); } catch (e) {} },
      broadcast(msg) { conns.forEach(c => { if (c.open) try { c.send(msg); } catch (e) {} }); },
      kick(pid) { const c = conns.get(pid); if (c) c.close(); },
      drop(pid) { const c = conns.get(pid); conns.delete(pid); if (c) try { c.close(); } catch (e) {} },
      close() { dead = true; peer && peer.destroy(); }
    };
    (function connect() {
      peer = new Peer(PEER_PREFIX + code, peerOpts());
      peer.on('open', () => { tries = 0; h.onReady(); });
      peer.on('connection', conn => {
        const pid = conn.metadata && conn.metadata.pid;
        if (!pid) { conn.close(); return; }
        conn.on('open', () => {
          const old = conns.get(pid);
          conns.set(pid, conn);
          if (old && old !== conn) try { old.close(); } catch (e) {}
          h.onJoin(pid);
        });
        conn.on('data', d => h.onMsg(pid, d));
        conn.on('close', () => { if (conns.get(pid) === conn) { conns.delete(pid); h.onLeave(pid); } });
        conn.on('error', () => {});
      });
      peer.on('disconnected', () => { if (!dead) setTimeout(() => { if (!dead && peer.disconnected && !peer.destroyed) peer.reconnect(); }, 1000); });
      peer.on('error', e => {
        if (dead) return;
        if (e.type === 'unavailable-id') {
          // بعد تحديث الصفحة يحتاج الخادم ثوانٍ ليحرر الرمز القديم
          if (opt.reclaim && tries++ < 10) { peer.destroy(); setTimeout(connect, 2500); h.onError('جاري استعادة الغرفة ' + code + '…'); return; }
          h.onError('رمز الغرفة مستخدم', 'taken'); return;
        }
        if (['network', 'server-error', 'socket-error', 'socket-closed', 'browser-incompatible'].includes(e.type)) {
          h.onError(e.type === 'browser-incompatible' ? 'المتصفح لا يدعم الاتصال المباشر' : 'مشكلة في الاتصال بالإنترنت، جاري إعادة المحاولة…');
          setTimeout(() => { if (!dead) { peer.destroy(); connect(); } }, 3000);
        }
      });
    })();
    return api;
  }

  /* ================= اللاعب ================= */
  async function join(code, pid, h) {
    const { mode } = await info();
    let lastMsg = Date.now(), api;
    const wrapped = Object.assign({}, h, {
      onOpen() { lastMsg = Date.now(); h.onOpen && h.onOpen(); },
      onMsg(m) { lastMsg = Date.now(); if (m && m.t === '_pong') return; h.onMsg && h.onMsg(m); }
    });
    api = mode === 'lan' ? joinWS(code, pid, wrapped) : joinPeer(code, pid, wrapped);
    if (!api) return null;
    const beat = setInterval(() => {
      api.send({ t: '_ping' });
      if (api.isOpen() && Date.now() - lastMsg > DEAD_MS) { lastMsg = Date.now(); api.reconnect(); }
    }, PING_MS);
    const onVis = () => {
      if (document.visibilityState !== 'visible') return;
      if (!api.isOpen() || Date.now() - lastMsg > PING_MS * 1.5) { lastMsg = Date.now(); api.reconnect(); }
      else api.send({ t: '_ping' });
    };
    document.addEventListener('visibilitychange', onVis);
    addEventListener('online', onVis);
    const close = api.close;
    api.close = () => { clearInterval(beat); document.removeEventListener('visibilitychange', onVis); close(); };
    return api;
  }

  function joinWS(code, pid, h) {
    let ws, dead = false, retry, opened = false;
    const api = {
      send(msg) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); },
      isOpen: () => !!ws && ws.readyState === 1,
      reconnect() { if (dead) return; clearTimeout(retry); try { ws.onclose = null; ws.close(); } catch (e) {} connect(); },
      close() { dead = true; clearTimeout(retry); ws && ws.close(); }
    };
    function connect() {
      ws = new WebSocket(wsUrl({ room: code, role: 'player', id: pid }));
      ws.onmessage = e => {
        const m = JSON.parse(e.data);
        if (m.t === '_noroom') { dead = true; h.onNoRoom && h.onNoRoom(); return; }
        if (m.t === '_ready') { opened = true; h.onOpen(); return; }
        if (m.t === '_hostgone') { h.onHostGone && h.onHostGone(); return; }
        if (m.t === '_hostback') { h.onOpen(); return; }
        h.onMsg(m);
      };
      ws.onclose = () => {
        if (dead) return;
        h.onClose && h.onClose();
        retry = setTimeout(connect, opened ? 1000 : 2500);
      };
    }
    connect();
    return api;
  }

  function joinPeer(code, pid, h) {
    if (!window.Peer) { h.onClose && h.onClose(); return null; }
    let peer, conn, dead = false, opened = false, retry, failures = 0;
    const api = {
      send(msg) { if (conn && conn.open) try { conn.send(msg); } catch (e) {} },
      isOpen: () => !!conn && conn.open,
      reconnect() {
        if (dead) return; clearTimeout(retry);
        if (conn) { const c = conn; conn = null; try { c.close(); } catch (e) {} }
        if (!peer || peer.destroyed) start();
        else if (peer.disconnected) peer.reconnect();
        else dial();
      },
      close() { dead = true; clearTimeout(retry); peer && peer.destroy(); }
    };
    function dial() {
      if (dead || !peer || peer.destroyed) return;
      const c = peer.connect(PEER_PREFIX + code, { metadata: { pid }, reliable: true, serialization: 'json' });
      conn = c;
      const guard = setTimeout(() => { if (conn === c && !c.open) { failures++; api.reconnect(); } }, 9000);
      c.on('open', () => { clearTimeout(guard); failures = 0; opened = true; h.onOpen(); });
      c.on('data', d => h.onMsg(d));
      c.on('close', () => { clearTimeout(guard); if (dead || conn !== c) return; h.onClose && h.onClose(); retry = setTimeout(dial, 1200); });
      c.on('error', () => {});
    }
    function start() {
      peer = new Peer(peerOpts());
      peer.on('open', dial);
      peer.on('disconnected', () => { if (!dead) setTimeout(() => { if (!dead && peer.disconnected && !peer.destroyed) peer.reconnect(); }, 1000); });
      peer.on('error', e => {
        if (dead) return;
        if (e.type === 'peer-unavailable') {
          if (!opened && failures++ >= 1) { dead = true; h.onNoRoom && h.onNoRoom(); }
          else { h.onHostGone && h.onHostGone(); retry = setTimeout(dial, 2500); }
        } else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) {
          h.onClose && h.onClose();
          retry = setTimeout(() => { if (!dead) { peer.destroy(); start(); } }, 2500);
        }
      });
    }
    start();
    return api;
  }

  /* ================= أدوات ================= */
  function newCode() { return String(Math.floor(1000 + Math.random() * 9000)); }

  function playerId() {
    let id;
    try { id = localStorage.getItem('ag_pid'); } catch (e) {}
    if (!id) { id = 'p' + Math.random().toString(36).slice(2, 10); try { localStorage.setItem('ag_pid', id); } catch (e) {} }
    return id;
  }

  /** رمز الغرفة المحفوظ لهذه النافذة (يبقى بعد التحديث) */
  function savedRoom(kind) { try { return sessionStorage.getItem('ag_room_' + kind); } catch (e) { return null; } }
  function saveRoom(kind, code) { try { sessionStorage.setItem('ag_room_' + kind, code); } catch (e) {} }

  /** رابط الانضمام الذي يُوضع في الـ QR */
  async function joinUrl(code) {
    const i = await info();
    let base = location.href.replace(/[^/]*([?#].*)?$/, '');
    const local = /^(localhost|127\.|\[::1\])/.test(location.hostname);
    if (i.mode === 'lan' && local && i.lan.length) base = i.lan[0] + '/';
    return base + 'play.html?room=' + code + (PEER_OVERRIDE ? '&peer=' + encodeURIComponent(PEER_OVERRIDE) : '');
  }

  /** إبقاء الشاشة مضاءة */
  let lock = null, wantLock = false;
  async function keepAwake(on) {
    wantLock = on !== false;
    try {
      if (wantLock && !lock && 'wakeLock' in navigator && document.visibilityState === 'visible') {
        lock = await navigator.wakeLock.request('screen');
        lock.addEventListener('release', () => { lock = null; });
      } else if (!wantLock && lock) { lock.release(); lock = null; }
    } catch (e) {}
  }
  document.addEventListener('visibilitychange', () => { if (wantLock) keepAwake(true); });

  window.Net = { info, host, join, newCode, playerId, joinUrl, keepAwake, savedRoom, saveRoom };
})();
