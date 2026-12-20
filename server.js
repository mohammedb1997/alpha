#!/usr/bin/env node
/*
 * ألفا جيمنج — سيرفر الشبكة المحلية (بدون أي مكتبات خارجية)
 * التشغيل:  node server.js        ثم افتح الرابط الظاهر على شاشة العرض
 * - يقدّم ملفات الموقع
 * - يربط الجوالات بشاشة المضيف عبر WebSocket على نفس شبكة الواي فاي
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const PORT = parseInt(process.env.PORT, 10) || 8080;
const ROOT = __dirname;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json'
};

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  }
  // عناوين الشبكات المنزلية أولاً
  out.sort((a, b) => (/^192\.168\./.test(b) - /^192\.168\./.test(a)) || (/^10\./.test(b) - /^10\./.test(a)));
  return out;
}

/* ---------------- بنك الأسئلة من PocketBase (اختياري) ----------------
 * عند ضبط PB_URL (مثل http://127.0.0.1:8090) يُولَّد js/qbank.js من مجموعة questions،
 * فأي تعديل في لوحة PocketBase يظهر في الألعاب بعد تحديث الصفحة (تخزين مؤقت PB_TTL ثانية).
 * إذا تعطّل PocketBase يُقدَّم الملف الثابت js/qbank.js كما هو.
 */
const PB_URL = (process.env.PB_URL || '').replace(/\/+$/, '');
const PB_TTL = (parseInt(process.env.PB_TTL, 10) || 60) * 1000;
let pbCache = { at: 0, body: null, count: 0, pending: null };

async function pbFetchAll() {
  const rows = [];
  for (let page = 1; ; page++) {
    const u = `${PB_URL}/api/collections/questions/records?page=${page}&perPage=1000&skipTotal=1&sort=created,id` +
      `&filter=${encodeURIComponent('active=true')}&fields=letter,question,answer,category,difficulty,type`;
    const r = await fetch(u, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error('PocketBase ' + r.status);
    const j = await r.json();
    for (const x of j.items) rows.push([x.letter, x.question, x.answer, x.category, x.difficulty, x.type]);
    if (j.items.length < 1000) break;
  }
  if (!rows.length) throw new Error('PocketBase: لا توجد أسئلة');
  return rows;
}

function pbQbank() {
  if (pbCache.body && Date.now() - pbCache.at < PB_TTL) return Promise.resolve(pbCache.body);
  if (!pbCache.pending) {
    pbCache.pending = pbFetchAll().then(rows => {
      const body = `/* بنك أسئلة ألفا جيمنج — ${rows.length} سؤالاً (من PocketBase) */\nwindow.QBANK=[\n` +
        rows.map(r => JSON.stringify(r)).join(',\n') + '\n];\n';
      pbCache = { at: Date.now(), body, count: rows.length, pending: null };
      return body;
    }).catch(e => {
      console.warn('⚠ PocketBase غير متاح، استخدام الملف الثابت:', e.message);
      pbCache.pending = null;
      return pbCache.body; // آخر نسخة ناجحة إن وُجدت، وإلا null ← الملف الثابت
    });
  }
  return pbCache.pending;
}

/* ---------------- HTTP ---------------- */
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/info') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({
      server: 'alpha-gaming', port: PORT, env: process.env.ALPHA_ENV || 'production',
      lan: lanAddresses().map(ip => `http://${ip}:${PORT}`),
      pb: PB_URL ? { url: PB_URL, questions: pbCache.count } : null
    }));
    return;
  }
  if (PB_URL && url.pathname === '/js/qbank.js') {
    const body = await pbQbank();
    if (body) {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end(body);
      return;
    }
  }
  let p = decodeURIComponent(url.pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.normalize(path.join(ROOT, p));
  if (!file.startsWith(ROOT) || path.basename(file).startsWith('.') || file.endsWith('server.js')) {
    res.writeHead(403); res.end('Forbidden'); return;
  }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('غير موجود'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

/* ---------------- WebSocket (RFC 6455, نصوص فقط) ---------------- */
function wsAccept(req, socket) {
  const key = req.headers['sec-websocket-key'];
  if (!key) { socket.destroy(); return false; }
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  socket.setNoDelay(true);
  return true;
}

function wsFrame(str, opcode = 1) {
  const payload = Buffer.from(str);
  const len = payload.length;
  let head;
  if (len < 126) { head = Buffer.alloc(2); head[1] = len; }
  else if (len < 65536) { head = Buffer.alloc(4); head[1] = 126; head.writeUInt16BE(len, 2); }
  else { head = Buffer.alloc(10); head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2); }
  head[0] = 0x80 | opcode;
  return Buffer.concat([head, payload]);
}

function wsWrap(socket, onText, onClose) {
  let buf = Buffer.alloc(0), frag = [], closed = false;
  const ws = {
    send(obj) { if (!closed && socket.writable) socket.write(wsFrame(typeof obj === 'string' ? obj : JSON.stringify(obj))); },
    close() { if (closed) return; closed = true; try { socket.end(wsFrame('', 8)); } catch (e) {} onClose(); }
  };
  socket.on('data', chunk => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const fin = buf[0] & 0x80, op = buf[0] & 0x0f, masked = buf[1] & 0x80;
      let len = buf[1] & 0x7f, off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
      if (len > 1 << 20) { socket.destroy(); return; }
      const need = off + (masked ? 4 : 0) + len;
      if (buf.length < need) return;
      let data = buf.subarray(off + (masked ? 4 : 0), need);
      if (masked) {
        const mask = buf.subarray(off, off + 4);
        data = Buffer.from(data);
        for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
      }
      buf = buf.subarray(need);
      if (op === 8) { ws.close(); return; }
      if (op === 9) { socket.write(wsFrame(data.toString(), 10)); continue; }
      if (op === 10) continue;
      if (op === 1 || op === 0) {
        frag.push(data);
        if (fin) { const text = Buffer.concat(frag).toString('utf8'); frag = []; onText(text); }
      }
    }
  });
  socket.on('close', () => { if (!closed) { closed = true; onClose(); } });
  socket.on('error', () => {});
  return ws;
}

/* ---------------- الغرف ---------------- */
// room: { host: ws|null, players: Map<pid, ws>, gone: timeout }
const rooms = new Map();

server.on('upgrade', (req, socket) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname !== '/ws') { socket.destroy(); return; }
  const room = (url.searchParams.get('room') || '').toUpperCase().slice(0, 8);
  const role = url.searchParams.get('role');
  const id = (url.searchParams.get('id') || '').slice(0, 40);
  if (!room || !wsAccept(req, socket)) return;

  if (role === 'host') {
    let r = rooms.get(room);
    if (!r) { r = { host: null, players: new Map() }; rooms.set(room, r); }
    clearTimeout(r.gone);
    if (r.host) r.host.close();
    const ws = wsWrap(socket, text => {
      let m; try { m = JSON.parse(text); } catch (e) { return; }
      if (m.to === '*') { const s = JSON.stringify(m.msg); r.players.forEach(p => p.send(s)); }
      else if (r.players.has(m.to)) r.players.get(m.to).send(m.msg);
      else if (m.kick && r.players.has(m.kick)) r.players.get(m.kick).close();
    }, () => {
      if (r.host !== ws) return;
      r.host = null;
      r.players.forEach(p => p.send({ t: '_hostgone' }));
      r.gone = setTimeout(() => { r.players.forEach(p => p.close()); rooms.delete(room); }, 10 * 60 * 1000);
    });
    r.host = ws;
    ws.send({ t: '_ready', room });
    r.players.forEach((p, pid) => { ws.send({ from: pid, msg: { t: '_open' } }); p.send({ t: '_hostback' }); });
    log(`🖥️  غرفة ${room} جاهزة`);
    return;
  }

  // لاعب
  const r = rooms.get(room);
  if (!r || !id) {
    const ws = wsWrap(socket, () => {}, () => {});
    ws.send({ t: '_noroom' });
    setTimeout(() => ws.close(), 200);
    return;
  }
  if (r.players.has(id)) r.players.get(id).close();
  const ws = wsWrap(socket, text => {
    let msg; try { msg = JSON.parse(text); } catch (e) { return; }
    if (r.host) r.host.send({ from: id, msg });
  }, () => {
    if (r.players.get(id) !== ws) return;
    r.players.delete(id);
    if (r.host) r.host.send({ from: id, msg: { t: '_close' } });
  });
  r.players.set(id, ws);
  ws.send({ t: '_ready', room });
  if (r.host) r.host.send({ from: id, msg: { t: '_open' } }); else ws.send({ t: '_hostgone' });
});

function log(s) { console.log(new Date().toLocaleTimeString('ar') + '  ' + s); }

server.listen(PORT, '0.0.0.0', () => {
  const lan = lanAddresses();
  console.log('\n  🎮  ألفا جيمنج يعمل الآن!\n');
  console.log('  افتح على شاشة العرض (لابتوب / تلفزيون):');
  console.log(`     http://localhost:${PORT}`);
  lan.forEach(ip => console.log(`     http://${ip}:${PORT}   ← الجوالات على نفس الواي فاي`));
  if (PB_URL) {
    console.log(`\n  بنك الأسئلة من PocketBase: ${PB_URL}`);
    pbQbank().then(b => console.log(b ? `  ✓ ${pbCache.count} سؤالاً` : '  ⚠ PocketBase غير متاح — الملف الثابت'));
  }
  console.log('\n  للإيقاف: Ctrl + C\n');
});
