# PHRONA — Vercel deploy

## Deploy (2 minutes)
1. Unzip. Push folder to GitHub, OR run: npm i -g vercel && vercel --prod
2. In Vercel: Add New Project -> import repo. Framework preset: Vite (auto-detected). Build: npm run build. Output: dist. No env vars needed.
3. Deploy. Vercel builds index.html + assets from src/App.tsx.

Local: npm install && npm run dev

## Important
This standalone build stores data in each visitor's browser localStorage (per-device). No accounts, no shared/synced data, AI is demonstration mode, no payments. Do not collect sensitive data. For public launch replace localStorage api() in src/App.tsx with production API + auth + PostgreSQL RLS (see handover package).
