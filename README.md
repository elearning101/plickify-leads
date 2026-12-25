# Plickify Leads

Niche-based client leads website. Users sign up with email + password and choose one niche
(Graphic Design, Digital Marketing, Web Design, AI / AI Automation, Video Editing).
Only users approved from the admin panel can see leads of their niche.

## Stack
- **Frontend**: `public/index.html` (single-file, no build)
- **Backend**: `server.js` (zero-dependency Node.js, works on Vercel serverless)
- **Database**: Supabase (PostgreSQL) — users + leads persist permanently
- **Hosting**: Vercel

## Run locally
```bash
npm start
# open http://localhost:3000  (file mode, uses data/db.json)
```
Admin panel: open the site, click **Admin**, enter `ADMIN_PASSWORD`
(default for local dev: `admin123` — change it in production).

To run locally against Supabase:
```bash
SUPABASE_URL=https://<project-ref>.supabase.co \
SUPABASE_SERVICE_KEY=<service_role key> \
npm start
```

## Deploy (Vercel + Supabase)
1. **Supabase**: create a project, open SQL Editor, run `supabase/schema.sql`.
2. **Vercel**: import this repo (Framework preset: Other, no build command).
3. **Vercel env vars** (Project Settings → Environment Variables), then redeploy:
   - `SUPABASE_URL` = `https://<project-ref>.supabase.co`
   - `SUPABASE_SERVICE_KEY` = Supabase legacy `service_role` key
     (Settings → API Keys → View legacy API keys)
   - `ADMIN_PASSWORD` = your admin panel password
   - `SESSION_SECRET` = any long random string (session signing)
4. First request auto-seeds the 30 leads from `data/leads.json` into Supabase.

## API
| Route | Method | Auth | Notes |
|---|---|---|---|
| `/api/niches` | GET | — | 5 niches |
| `/api/signup` | POST | — | name, email, password, niche |
| `/api/login` | POST | — | returns signed token |
| `/api/me` | GET | Bearer | current user |
| `/api/leads` | GET | Bearer | approved users only, filtered by niche |
| `/api/admin/*` | * | `x-admin-password` | users, leads, approve, leads/add |
