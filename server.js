// Plickify Leads — backend (Vercel serverless + Supabase database, zero dependencies)
// Production (Vercel): SUPABASE_URL + SUPABASE_SERVICE_KEY set thakle Supabase-e save hobe.
// Local dev: env na thakle data/db.json file-mode-e chole.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';
const ADMIN_EMAIL = String(process.env.ADMIN_EMAIL || '').toLowerCase();
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || '';
const NICHES = ['Graphic Design', 'Digital Marketing', 'Web Design', 'AI / AI Automation', 'Video Editing'];

const SUPABASE_URL = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_KEY || '';
const SESSION_SECRET = process.env.SESSION_SECRET || SUPABASE_KEY || 'plickify-dev-secret';
const CLOUD = Boolean(SUPABASE_URL && SUPABASE_KEY);

const DB_FILE = path.join(__dirname, 'data', 'db.json');
const SEED_FILE = path.join(__dirname, 'data', 'leads.json');

const hash = (pw, salt) => crypto.scryptSync(String(pw), salt, 32).toString('hex');
const roleFor = (email) => (ADMIN_EMAIL && email === ADMIN_EMAIL ? 'admin' : 'user');

// ---------- session tokens (stateless — works across serverless instances) ----------
const signToken = (email) => {
  const payload = Buffer.from(JSON.stringify({ e: email, x: Date.now() + 30 * 86400000 })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return payload + '.' + sig;
};
const readToken = (token) => {
  const [payload, sig] = String(token || '').split('.');
  if (!payload || !sig) return null;
  const expect = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const a = Buffer.from(sig), b = Buffer.from(expect);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const d = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return d.e && Date.now() < d.x ? d.e : null;
  } catch (e) { return null; }
};

// ---------- file store (local dev fallback) ----------
let fileDb = { users: [], leads: [] };
function fileInit() {
  try { fileDb = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch (e) {}
  if (!Array.isArray(fileDb.leads) || !fileDb.leads.length) {
    try { fileDb.leads = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8')); } catch (e) {}
  }
  if (!Array.isArray(fileDb.users)) fileDb.users = [];
}
const fileSave = () => { try { fs.writeFileSync(DB_FILE, JSON.stringify(fileDb, null, 1)); } catch (e) {} };
if (!CLOUD) fileInit();

// ---------- supabase REST helper ----------
async function sb(method, endpoint, payload) {
  const r = await fetch(SUPABASE_URL + '/rest/v1/' + endpoint, {
    method,
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: 'Bearer ' + SUPABASE_KEY,
      'Content-Type': 'application/json',
      ...(payload ? { Prefer: 'return=representation' } : {}),
    },
    body: payload ? JSON.stringify(payload) : undefined,
  });
  const text = await r.text();
  if (!r.ok) { const e = new Error(text || r.statusText); e.status = r.status; throw e; }
  try { return text ? JSON.parse(text) : null; } catch (e) { return null; }
}
const q = (s) => encodeURIComponent(s);

// ---------- unified store ----------
const store = {
  async user(email) {
    if (!CLOUD) return fileDb.users.find((u) => u.email === email) || null;
    const rows = await sb('GET', 'users?select=*&email=eq.' + q(email) + '&limit=1');
    return (rows && rows[0]) || null;
  },
  async users() {
    if (!CLOUD) return fileDb.users;
    return (await sb('GET', 'users?select=*&order=created_at.asc')) || [];
  },
  async addUser(u) {
    if (!CLOUD) { fileDb.users.push(u); fileSave(); return u; }
    const { createdAt, ...rest } = u;
    const rows = await sb('POST', 'users', { ...rest, created_at: createdAt || new Date().toISOString() });
    return (rows && rows[0]) || null;
  },
  async updateUser(email, patch) {
    if (!CLOUD) {
      const u = fileDb.users.find((x) => x.email === email);
      if (u) Object.assign(u, patch);
      fileSave();
      return u || null;
    }
    const rows = await sb('PATCH', 'users?email=eq.' + q(email), patch);
    return (rows && rows[0]) || null;
  },
  async leads() {
    if (!CLOUD) return fileDb.leads;
    return (await sb('GET', 'leads?select=*&order=id.asc')) || [];
  },
  async addLead(l) {
    if (!CLOUD) {
      const lead = { id: Math.max(0, ...fileDb.leads.map((x) => x.id || 0)) + 1, ...l };
      fileDb.leads.unshift(lead);
      fileSave();
      return lead;
    }
    const rows = await sb('POST', 'leads', l);
    return (rows && rows[0]) || null;
  },
};

// ---------- seed data (30 leads) into Supabase on first run ----------
let seedPromise = null;
async function ensureSeed() {
  if (!CLOUD) return;
  if (!seedPromise) {
    seedPromise = (async () => {
      const existing = await sb('GET', 'leads?select=id&limit=1');
      if (existing && existing.length) return;
      const seed = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8'));
      const rows = seed.map(({ id, ...rest }) => rest);
      for (let i = 0; i < rows.length; i += 50) await sb('POST', 'leads', rows.slice(i, i + 50));
      console.log('Seeded ' + rows.length + ' leads into Supabase.');
    })().catch((e) => { seedPromise = null; console.error('Seed failed: ' + e.message); });
  }
  return seedPromise;
}

// ---------- http helpers ----------
function send(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}
function redirect(res, to) {
  res.writeHead(302, { Location: to });
  res.end();
}
function siteUrl(req) {
  if (process.env.SITE_URL) return String(process.env.SITE_URL).replace(/\/$/, '');
  const proto = req.headers['x-forwarded-proto'] || 'http';
  return proto + '://' + (req.headers.host || 'localhost:3000');
}
function body(req) {
  return new Promise((resolve) => {
    let d = '';
    req.on('data', (c) => { d += c; if (d.length > 1e6) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(d || '{}')); } catch (e) { resolve({}); } });
  });
}
const hasAdminPassword = (req) => req.headers['x-admin-password'] === ADMIN_PASSWORD;
async function currentUser(req) {
  const email = readToken((req.headers.authorization || '').replace(/^Bearer\s+/i, ''));
  if (!email) return null;
  return store.user(email);
}
async function isAdminRequest(req) {
  if (hasAdminPassword(req)) return true;
  const u = await currentUser(req);
  return Boolean(u && u.role === 'admin');
}
const publicUser = (u) => ({ name: u.name, email: u.email, niche: u.niche || null, approved: !!u.approved, role: u.role || 'user' });

// ---------- Google OAuth ----------
async function googleRedirect(req, res) {
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET)
    return send(res, 503, { error: 'Google login ekhon set kora hoyni. Email + password diye login korun.' });
  const params = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: siteUrl(req) + '/api/auth/google/callback',
    response_type: 'code',
    scope: 'openid email profile',
    prompt: 'select_account',
    state: crypto.randomBytes(8).toString('hex'),
  });
  redirect(res, 'https://accounts.google.com/o/oauth2/v2/auth?' + params.toString());
}
async function googleCallback(req, res, url) {
  const site = siteUrl(req);
  const fail = () => redirect(res, '/?e=google');
  try {
    const code = url.searchParams.get('code');
    if (!code) return fail();
    const tokRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        redirect_uri: site + '/api/auth/google/callback',
        grant_type: 'authorization_code',
      }),
    });
    const tok = await tokRes.json();
    if (!tok.access_token) return fail();
    const infoRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: 'Bearer ' + tok.access_token },
    });
    const info = await infoRes.json();
    if (!info || !info.email) return fail();
    const em = String(info.email).toLowerCase();
    let u = await store.user(em);
    if (!u) {
      const salt = crypto.randomBytes(8).toString('hex');
      const nu = {
        name: info.name || em.split('@')[0],
        email: em,
        salt,
        pass: crypto.randomBytes(24).toString('hex'), // random — Google users can't password-login
        niche: null,
        approved: false,
        role: roleFor(em),
        createdAt: new Date().toISOString(),
      };
      try {
        await store.addUser(nu);
        u = nu;
      } catch (e) {
        u = await store.user(em);
        if (!u) return fail();
      }
    } else if (roleFor(em) === 'admin' && u.role !== 'admin') {
      u = (await store.updateUser(em, { role: 'admin' })) || u;
    }
    return redirect(res, '/?t=' + signToken(u.email));
  } catch (e) {
    console.error('Google callback error:', e.message);
    return fail();
  }
}

// ---------- routes ----------
async function route(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;

  if (p === '/' || p === '/index.html' || p === '/login' || p === '/signup' || p === '/api/spa' || p === '/spa') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(fs.readFileSync(path.join(__dirname, 'public', 'index.html')));
  }
  if (p === '/api/niches') return send(res, 200, { niches: NICHES });

  if (p === '/api/auth/google') return googleRedirect(req, res);
  if (p === '/api/auth/google/callback') return googleCallback(req, res, url);

  if (p === '/api/signup' && req.method === 'POST') {
    const { name, email, password, niche } = await body(req);
    if (!name || !email || !password)
      return send(res, 400, { error: 'Name, email ar password lagbe.' });
    const em = String(email).toLowerCase();
    if (await store.user(em))
      return send(res, 400, { error: 'Ei email diye agei signup kora ache. Login korun.' });
    const salt = crypto.randomBytes(8).toString('hex');
    const user = {
      name, email: em, salt, pass: hash(password, salt),
      niche: NICHES.includes(niche) ? niche : null,
      approved: false, role: roleFor(em), createdAt: new Date().toISOString(),
    };
    try {
      await store.addUser(user);
    } catch (e) {
      if (e.status === 409 || /23505/.test(e.message))
        return send(res, 400, { error: 'Ei email diye agei signup kora ache. Login korun.' });
      throw e;
    }
    return send(res, 200, { ok: true, message: 'Signup hoyeche! Ekhon login korun — login er por apply form khulbe.' });
  }

  if (p === '/api/login' && req.method === 'POST') {
    const { email, password } = await body(req);
    const em = String(email || '').toLowerCase();
    let u = await store.user(em);
    if (!u || !u.pass || u.pass !== hash(String(password || ''), u.salt))
      return send(res, 401, { error: 'Email ba password vul.' });
    if (roleFor(em) === 'admin' && u.role !== 'admin')
      u = (await store.updateUser(em, { role: 'admin' })) || u;
    return send(res, 200, { token: signToken(u.email), user: publicUser(u) });
  }

  if (p === '/api/me') {
    const u = await currentUser(req);
    if (!u) return send(res, 401, { error: 'Login korun.' });
    return send(res, 200, { user: publicUser(u) });
  }

  if (p === '/api/apply' && req.method === 'POST') {
    const u = await currentUser(req);
    if (!u) return send(res, 401, { error: 'Login korun.' });
    const { niche } = await body(req);
    if (!NICHES.includes(niche)) return send(res, 400, { error: 'Ekta valid niche lagbe.' });
    if (u.approved) return send(res, 400, { error: 'Apni already approved — abar apply dorkar nai.' });
    const updated = await store.updateUser(u.email, { niche, approved: false });
    return send(res, 200, {
      ok: true,
      message: 'Application joma hoyeche! Admin approve korlei lead dekhte parben.',
      user: publicUser(updated || u),
    });
  }

  if (p === '/api/leads') {
    const u = await currentUser(req);
    if (!u) return send(res, 401, { error: 'Login korun.' });
    if (!u.niche) return send(res, 403, { error: 'Prothome apply form submit korun.', apply: true });
    if (!u.approved) return send(res, 403, { error: 'Admin approval baki ache.', pending: true });
    await ensureSeed();
    const leads = await store.leads();
    return send(res, 200, { niche: u.niche, leads: leads.filter((l) => l.niche === u.niche) });
  }

  // ---- Admin (role=admin token OR admin password header) ----
  if (p.startsWith('/api/admin/')) {
    if (!(await isAdminRequest(req))) return send(res, 401, { error: 'Admin access lagbe.' });
    if (p === '/api/admin/users') {
      const users = await store.users();
      return send(res, 200, { users: users.map(publicUser) });
    }
    if (p === '/api/admin/leads') {
      await ensureSeed();
      return send(res, 200, { leads: await store.leads() });
    }
    if (p === '/api/admin/approve' && req.method === 'POST') {
      const { email, approved, niche } = await body(req);
      const u = await store.user(String(email || '').toLowerCase());
      if (!u) return send(res, 404, { error: 'User paoa jay ni.' });
      const patch = {};
      if (typeof approved === 'boolean') patch.approved = approved;
      if (niche && NICHES.includes(niche)) patch.niche = niche;
      if (!Object.keys(patch).length) return send(res, 400, { error: 'Kichu update lagbe.' });
      const updated = await store.updateUser(u.email, patch);
      return send(res, 200, { ok: true, user: publicUser(updated || u) });
    }
    if (p === '/api/admin/leads/add' && req.method === 'POST') {
      const l = await body(req);
      if (!l.title || !NICHES.includes(l.niche)) return send(res, 400, { error: 'Title ar niche lagbe.' });
      const lead = await store.addLead({
        score: l.score || 'WARM', title: l.title, niche: l.niche,
        found: new Date().toISOString().slice(0, 10),
        group: l.group || '', postLink: l.postLink || '',
        requirement: l.requirement || '', status: l.status || '', message: l.message || '',
      });
      return send(res, 200, { ok: true, lead });
    }
  }

  send(res, 404, { error: 'Not found' });
}

const handler = async (req, res) => {
  try {
    await route(req, res);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: 'Server error. Abare try korun.' });
  }
};

if (require.main === module) {
  const http = require('http');
  const PORT = process.env.PORT || 3000;
  http.createServer(handler).listen(PORT, () => console.log('Plickify Leads running on port ' + PORT + (CLOUD ? ' (Supabase)' : ' (file mode)')));
}
module.exports = handler;
