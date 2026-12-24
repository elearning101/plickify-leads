# Plickify Leads

Niche-based client leads website. Users sign up with email + password and choose one niche
(Graphic Design, Digital Marketing, Web Design, AI / AI Automation, Video Editing).
Only users approved from the admin panel can see leads of their niche.

## Run locally
```bash
npm start
# open http://localhost:3000
```
Admin panel: open the site, click **Admin**, enter `ADMIN_PASSWORD`
(default for local dev: `admin123` — change it in production).

## Deploy (live link)
1. Push this repo to GitHub.
2. On [Render](https://render.com): New → Web Service → connect this repo.
   Build: `npm install`, Start: `npm start`. Set env var `ADMIN_PASSWORD`.
   Render gives a live URL like `https://plickify-leads.onrender.com`.
   (A `render.yaml` is included for one-click Blueprint deploy.)

Note: free hosting uses an ephemeral disk, so signups added at runtime may reset on
redeploy/restart. Seed leads in `data/leads.json` always load. For permanent user data,
attach a persistent disk or database.

## Deploy on Vercel
1. On [vercel.com](https://vercel.com): Add New → Project → import `plickify-leads` repo.
2. Framework preset: Other. No build command needed. Deploy.
3. Set env var `ADMIN_PASSWORD` in Project Settings → Environment Variables, then redeploy.
Live URL will look like `https://plickify-leads.vercel.app`.
Note: Vercel serverless storage is ephemeral — signups may reset; seed leads always load.
