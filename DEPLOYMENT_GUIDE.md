# LifeOS Deployment Guide

## 1. Deployment Architecture

LifeOS uses a split deployment topology:

1. **Frontend (`client/`)**: Hosted on **Vercel** (`https://life-os-hia8.vercel.app/`), connected to GitHub (`ananthakumarbCSE/lifeOS`).
2. **Backend (`server/`)**: Hosted as a persistent Node.js Web Service on **Render** (`https://lifeos-api-qnfy.onrender.com`).
3. **Database**: **MongoDB Atlas**.
4. **Proxy Rewrite**: `client/next.config.ts` proxies `/api/:path*` -> `${BACKEND_API_URL}/api/:path*` so auth cookies (`HttpOnly`, `SameSite=Strict`, `Path=/api/auth`) work same-origin on Vercel.

> **Important (Agentic AI Compatibility):** Because `server/` runs on Render as a persistent Express server (not Vercel Serverless Functions), long-running AI requests (up to 60–90s) and the optional `agent-monitor.service.ts` interval loop are supported natively. Do not move `server/` to short-timeout serverless functions without migrating `agent-monitor.service.ts` to an external cron/queue.

---

## 2. Backend Deployment (Render)

1. Connect the `ananthakumarbCSE/lifeOS` GitHub repository to your Render Web Service.
2. Configure service settings:
   - **Root Directory**: `server`
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm start`
   - **Node Version**: 20+ (22 or 24 recommended)
3. Set all required backend environment variables in Render (see [ENVIRONMENT_VARIABLES.md](./ENVIRONMENT_VARIABLES.md)):
   - `NODE_ENV=production`
   - `MONGODB_URI` (MongoDB Atlas connection string with Render IP access / `0.0.0.0/0` network access)
   - `JWT_ACCESS_SECRET` (>= 32 chars)
   - `JWT_REFRESH_SECRET` (>= 32 chars)
   - `GEMINI_API_KEY` (Google AI Studio free-tier key)
   - `CLIENT_URL=https://life-os-hia8.vercel.app`
   - Optional YouTube AI overrides: `YOUTUBE_AI_PROVIDER`, `YOUTUBE_AI_MODEL`, `GROQ_API_KEY`
   - Optional Agent Monitor: `AGENT_MONITOR_INTERVAL_MS=0` (or `900000` for 15-min checks)

---

## 3. Frontend Deployment (Vercel)

1. Connect `ananthakumarbCSE/lifeOS` to your Vercel project.
2. Configure project settings:
   - **Root Directory**: `client`
   - **Framework Preset**: Next.js
   - **Build Command**: `npm run build`
3. Set frontend environment variables in Vercel:
   - `NEXT_PUBLIC_API_URL=/api`
   - `BACKEND_API_URL=https://lifeos-api-qnfy.onrender.com` (optional; defaults to this URL in `next.config.ts`)

---

## 4. Production Smoke-Test Procedure

After deploying both services:

1. Check backend health (allow up to 45s on Render free tier cold start):
   ```bash
   curl https://lifeos-api-qnfy.onrender.com/api/health
   ```
   Expected: `{"status":"ok","timestamp":"..."}`
2. Open `https://life-os-hia8.vercel.app/` in a browser and confirm:
   - Redirects cleanly to `/login` when unauthenticated.
   - `/register` renders without console errors.
   - Login, Canvas load, YouTube Action Extractor, and Agent panel work end-to-end.
   - Refreshing the page preserves the session via `/api/auth/refresh`.

---

## 5. Rollback Procedure

- **Vercel**: Open the Vercel Dashboard -> Deployments -> select the last known good deployment -> click **Promote to Production**.
- **Render**: Open the Render Dashboard -> Events/Deploys -> click **Rollback to this deploy** on the previous stable commit.
- **Git**: Revert the commit on `main` (`git revert <sha>`) and push to trigger clean rebuilds on both platforms.
