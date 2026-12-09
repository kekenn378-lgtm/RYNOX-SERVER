// RYNOX API - upload ke server Pterodactyl (egg Node.js), file utama: server.js
// Fungsi: (1) angka GLOBAL untuk semua pengguna, (2) menerima pesan inbox dari semua akun.
// Ganti ADMIN_KEY di bawah dengan kunci rahasia kamu (atau set variabel ADMIN_KEY di panel).
const http = require('http');
const fs = require('fs');

const PORT = process.env.SERVER_PORT || process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || 'GANTI_KUNCI_INI';
const GFILE = 'global.json', IFILE = 'inbox.json';

let n = 1;
try { n = JSON.parse(fs.readFileSync(GFILE, 'utf8')).n; } catch (e) {}
let inbox = [];
try { inbox = JSON.parse(fs.readFileSync(IFILE, 'utf8')); } catch (e) {}
if (!Array.isArray(inbox)) inbox = [];

const hits = new Map(); // batas 30 pesan / menit per alamat IP (anti spam)
function limited(ip) {
  const now = Date.now();
  const a = (hits.get(ip) || []).filter(t => now - t < 60000);
  a.push(now); hits.set(ip, a);
  return a.length > 30;
}
function send(res, code, obj) {
  res.writeHead(code, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Key',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Cache-Control': 'no-store'
  });
  res.end(code === 204 ? undefined : JSON.stringify(obj));
}
function body(req, cb) {
  let b = '';
  req.on('data', d => { b += d; if (b.length > 4000) req.destroy(); });
  req.on('end', () => { try { cb(null, JSON.parse(b || '{}')); } catch (e) { cb(e); } });
}
const isAdmin = req => req.headers['x-admin-key'] === ADMIN_KEY;

http.createServer((req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204, {});
  const path = req.url.split('?')[0];

  if (path === '/global') {
    if (req.method === 'GET') return send(res, 200, { n });
    if (req.method === 'POST') {
      if (!isAdmin(req)) return send(res, 401, { error: 'unauthorized' });
      return body(req, (err, o) => {
        const v = parseInt(o && o.n, 10);
        if (err || isNaN(v) || v < 0 || v > 999) return send(res, 400, { error: 'harus 0-999' });
        n = v; fs.writeFileSync(GFILE, JSON.stringify({ n }));
        send(res, 200, { n });
      });
    }
  }

  if (path === '/inbox') {
    if (req.method === 'POST') { // semua akun kirim pesan ke sini
      const ip = req.socket.remoteAddress;
      if (limited(ip)) return send(res, 429, { error: 'terlalu cepat' });
      return body(req, (err, o) => {
        if (err) return send(res, 400, { error: 'bad json' });
        const from = String(o.from || 'tamu').slice(0, 40);
        const text = String(o.text || '').trim().slice(0, 500);
        if (!text) return send(res, 400, { error: 'kosong' });
        if (n === 0 && from.toLowerCase() !== 'kenan') return send(res, 403, { error: 'sender off' });
        const time = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });
        inbox.push({ from, text, time, role: String(o.role || '').slice(0, 20) });
        if (inbox.length > 500) inbox = inbox.slice(-500);
        fs.writeFileSync(IFILE, JSON.stringify(inbox));
        send(res, 200, { ok: true });
      });
    }
    if (req.method === 'GET') { // hanya admin (kenan) yang boleh baca
      if (!isAdmin(req)) return send(res, 401, { error: 'unauthorized' });
      return send(res, 200, { messages: inbox });
    }
  }

  if (path === '/inbox/clear' && req.method === 'POST') {
    if (!isAdmin(req)) return send(res, 401, { error: 'unauthorized' });
    inbox = []; fs.writeFileSync(IFILE, '[]');
    return send(res, 200, { ok: true });
  }

  send(res, 404, { error: 'not found' });
}).listen(PORT, '0.0.0.0', () => console.log('RYNOX API jalan di port ' + PORT));
