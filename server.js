// Plickify Leads — backend (Node.js, no dependencies)
// Signup/login, admin-approved access, niche-based leads.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';
const NICHES = ['Graphic Design', 'Digital Marketing', 'Web Design', 'AI / AI Automation', 'Video Editing'];
const DB_FILE = path.join(__dirname, 'data', 'db.json');
const SEED_FILE = path.join(__dirname, 'data', 'leads.json');

let db = { users: [], leads: [] };
try { db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch (e) {}
if (!db.leads || !db.leads.length) {
  try { db.leads = require('./data/leads.json'); } catch (e) { try { db.leads = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8')); } catch (e2) { db.leads = []; } }
}
if (!db.users) db.users = [];
const save = () => { try { fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 1)); } catch (e) {} };
save();

const hash = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
const sessions = new Map(); // token -> email

function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(body);
}
function body(req) {
  return new Promise((resolve) => {
    let d = '';
    req.on('data', (c) => { d += c; if (d.length > 1e6) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(d || '{}')); } catch (e) { resolve({}); } });
  });
}
const isAdmin = (req) => req.headers['x-admin-password'] === ADMIN_PASSWORD;
const currentUser = (req) => {
  const email = sessions.get((req.headers.authorization || '').replace('Bearer ', ''));
  return db.users.find((u) => u.email === email) || null;
};
const publicUser = (u) => ({ name: u.name, email: u.email, niche: u.niche, approved: u.approved });

const handler = async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;

  if (p === '/' || p === '/index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(fs.readFileSync(path.join(__dirname, 'public', 'index.html')));
  }
  if (p === '/api/niches') return send(res, 200, { niches: NICHES });

  if (p === '/api/signup' && req.method === 'POST') {
    const { name, email, password, niche } = await body(req);
    if (!name || !email || !password || !NICHES.includes(niche))
      return send(res, 400, { error: 'Name, email, password ar niche lagbe.' });
    if (db.users.some((u) => u.email === email.toLowerCase()))
      return send(res, 400, { error: 'Ei email diye agei signup kora ache. Login korun.' });
    const salt = crypto.randomBytes(8).toString('hex');
    const user = { name, email: email.toLowerCase(), salt, pass: hash(password, salt), niche, approved: false, createdAt: new Date().toISOString() };
    db.users.push(user); save();
    return send(res, 200, { ok: true, message: 'Signup hoyeche. Admin approve korle lead dekhte parben.' });
  }

  if (p === '/api/login' && req.method === 'POST') {
    const { email, password } = await body(req);
    const u = db.users.find((x) => x.email === String(email || '').toLowerCase());
    if (!u || u.pass !== hash(String(password || ''), u.salt))
      return send(res, 401, { error: 'Email ba password vul.' });
    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, u.email);
    return send(res, 200, { token, user: publicUser(u) });
  }

  if (p === '/api/me') {
    const u = currentUser(req);
    if (!u) return send(res, 401, { error: 'Login korun.' });
    return send(res, 200, { user: publicUser(u) });
  }

  if (p === '/api/leads') {
    const u = currentUser(req);
    if (!u) return send(res, 401, { error: 'Login korun.' });
    if (!u.approved) return send(res, 403, { error: 'Admin approval baki ache.', pending: true });
    return send(res, 200, { niche: u.niche, leads: db.leads.filter((l) => l.niche === u.niche) });
  }

  // ---- Admin ----
  if (p.startsWith('/api/admin/')) {
    if (!isAdmin(req)) return send(res, 401, { error: 'Admin password vul.' });
    if (p === '/api/admin/users') return send(res, 200, { users: db.users.map(publicUser) });
    if (p === '/api/admin/leads') return send(res, 200, { leads: db.leads });
    if (p === '/api/admin/approve' && req.method === 'POST') {
      const { email, approved, niche } = await body(req);
      const u = db.users.find((x) => x.email === email);
      if (!u) return send(res, 404, { error: 'User paoa jay ni.' });
      if (typeof approved === 'boolean') u.approved = approved;
      if (niche && NICHES.includes(niche)) u.niche = niche;
      save();
      return send(res, 200, { ok: true, user: publicUser(u) });
    }
    if (p === '/api/admin/leads/add' && req.method === 'POST') {
      const l = await body(req);
      if (!l.title || !NICHES.includes(l.niche)) return send(res, 400, { error: 'Title ar niche lagbe.' });
      const lead = { id: Math.max(0, ...db.leads.map((x) => x.id || 0)) + 1, score: l.score || 'WARM', title: l.title, niche: l.niche, found: new Date().toISOString().slice(0, 10), group: l.group || '', postLink: l.postLink || '', requirement: l.requirement || '', status: l.status || '', message: l.message || '' };
      db.leads.unshift(lead); save();
      return send(res, 200, { ok: true, lead });
    }
  }

  send(res, 404, { error: 'Not found' });
};

if (require.main === module) {
  http.createServer(handler).listen(PORT, () => console.log('Plickify Leads running on port ' + PORT));
}
module.exports = handler;
