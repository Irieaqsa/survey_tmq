# The Reader’s Compass — Long After the Bridge

Full-stack survey web app for **The Midnight Quill** with:

- **Smoothed, accessible frontend** (`public/index.html`, `public/styles.css`, `public/app.js`) — preserves the exact literary design, manuscript reading cards, and questions, now with in-place selection updates (no DOM flash), smooth transitions, keyboard focus rings, draft auto-save, and receipt IDs.
- **Anonymous backend & SQL database** (`server.js`, `db.js`) — Express 5 API with zero-setup built-in SQLite (`node:sqlite`, stored in `./data/survey.sqlite`) and automatic **PostgreSQL** support when `DATABASE_URL` is set.
- **Privacy separation by design** — `responses` and `subscribers` are strictly isolated tables with zero foreign keys, emails, or IP addresses stored on survey responses.
- **Protected Researcher View** — password-authenticated analytics dashboard with Group A/B/C filtering, extract averages, qualitative comment viewer, individual response management, JSON/CSV/Opt-Ins CSV exports, and deduplicated JSON import.
- **Optional Google Sheets mirror** — set `GOOGLE_SHEETS_WEBHOOK_URL` to mirror new submissions to your existing Google Apps Script `/exec` endpoint.

## Run Locally

```bash
npm install
cp .env.example .env   # then set RESEARCHER_PASSWORD
npm start
```

Open `http://localhost:3000`. Click **Researcher View** in the footer and sign in with your `RESEARCHER_PASSWORD`.

## Publish to Render (matches `the-midnight-quill.onrender.com`)

1. Push this folder to a GitHub repository.
2. In Render, choose **New + → Blueprint** and connect the repository (`render.yaml` is already included).
3. Add these environment variables in Render:
   - `RESEARCHER_PASSWORD`: your strong dashboard password
   - `DATABASE_URL`: (recommended for persistence across free-tier restarts) a free Postgres URL from Render Postgres, Supabase, or Neon
   - `GOOGLE_SHEETS_WEBHOOK_URL`: (optional) your Google Apps Script `/exec` URL

## Environment Variables

| Variable | Required | Description |
| --- | --- | --- |
| `PORT` | No | HTTP port (default `3000`) |
| `RESEARCHER_PASSWORD` | Recommended | Password for Researcher View login (auto-generated in logs if omitted) |
| `SESSION_SECRET` | Recommended | HMAC secret for signing HttpOnly session cookies |
| `DB_PATH` | No | SQLite file path when `DATABASE_URL` is not set (default `./data/survey.sqlite`) |
| `DATABASE_URL` | Optional | PostgreSQL connection string (`postgres://...`) |
| `GOOGLE_SHEETS_WEBHOOK_URL` | Optional | Mirror submissions to your Google Sheets Apps Script `/exec` URL |
| `COOKIE_SECURE` | Production | Set `true` behind HTTPS so session cookies include the `Secure` flag |
