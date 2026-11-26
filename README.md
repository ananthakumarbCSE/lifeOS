# LifeOS — AI-Powered Visual Second Brain

**LifeOS** is a production-grade personal operating system and visual planning dashboard that transforms unstructured goals, learning videos, and natural-language planning requests into an interactive visual workspace.

---

## Architecture Overview

LifeOS is organized as a two-package monorepo:

- **`client/`** — Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS v4 + React Flow (`@xyflow/react`) + Zustand + Axios.
- **`server/`** — Express + TypeScript API + MongoDB Atlas (Mongoose) + JWT Auth (Refresh Token Rotation & Reuse Detection) + Zod validation + Gemini / Groq AI integrations.

### Production Deployment Topology
- **Frontend**: Deployed on **Vercel** (`https://life-os-hia8.vercel.app/`).
- **Backend**: Deployed as a persistent Node.js web service on **Render** (`https://lifeos-api-qnfy.onrender.com`).
- **Same-Origin Cookie Proxy**: `client/next.config.ts` rewrites `/api/:path*` to `${BACKEND_API_URL}/api/:path*` (defaulting to the Render backend), enabling `HttpOnly`, `SameSite=Strict` refresh cookies in production.
- **Database**: **MongoDB Atlas**.

---

## Key Capabilities

1. **Natural Language Brain Dump**: Extracts goals, priorities, time estimates, and sub-tasks into a staging `AIAnalysis` record for user approval before writing to the canvas.
2. **Draggable Visual Planning Canvas**: Interactive React Flow workspace supporting Goals, Tasks, Projects, Events, and Warning nodes, polymorphic edges, MiniMap, adaptive auto-layout, and 500ms debounced position persistence.
3. **Hybrid Conflict Detection**:
   - **Deterministic**: Overlapping events, heavy deadlines < 48 hours apart, and weekly workload exceeding configured `workHoursPerDay * 7`.
   - **AI Cognitive**: Detects mental interference, unrealistic scope estimates, and missing dependencies.
4. **Upgraded YouTube Action Extractor (Free-Tier AI)**:
   - Supports `watch`, `youtu.be`, `shorts`, `embed`, `live`, `m.youtube.com`, and `music.youtube.com` URLs.
   - Fetches official title/availability via YouTube oEmbed and English-preferred captions via `youtube-transcript-plus` with HTML-entity decoding and smart head/middle/tail sampling for long lectures.
   - Uses a dedicated free-tier AI service (`server/src/services/ai/youtube-ai.service.ts`) supporting **Gemini 3.8 Flash** with automatic free-tier fallback (`gemini-3.5-flash-lite`, `gemini-3-flash-preview`, `gemini-2.5-flash`) or **Groq Llama 3.3 70B** (`llama-3.3-70b-versatile`).
   - Validates output with Zod, prevents duplicate roadmaps (`409`), and creates connected sequential `depends-on` task nodes on the canvas.
5. **Weekly Planning Engine**: Generates a 7-day schedule respecting daily working-hour limits and existing scheduled events.
6. **Agentic AI Workspace Assistant**:
   - Inspects live Goals, Tasks, Events, and persisted `AgentMemory`.
   - Generates structured tool-action plans (`create_task`, `update_task`) stored in `AIAnalysis` and `AgentRun` (`status: 'planned'`).
   - Enforces explicit human approval before any database mutation, prevents duplicate/concurrent execution (`400`/`409`), updates parent goal completion percentages, and supports an optional background due-task monitor (`agent-monitor.service.ts`).

---

## Local Quick Start

### Prerequisites
- Node.js v20+ (verified on v24.12.0)
- MongoDB Atlas URI (or local MongoDB)
- Free-tier Google AI Studio `GEMINI_API_KEY` (and optionally a free `GROQ_API_KEY`)

### 1. Configure Environment
Copy `.env.example` to `server/.env` and populate your credentials (see [ENVIRONMENT_VARIABLES.md](./ENVIRONMENT_VARIABLES.md)).

### 2. Run Backend
```bash
cd server
npm install
npm run dev
```

### 3. Run Frontend
```bash
cd client
npm install
npm run dev
```

Open `http://localhost:3000`.

---

## Automated Testing

```bash
# Backend unit tests (deterministic, no network required)
cd server
npm run test:unit

# Backend live integration suite (MongoDB + YouTube + live free-tier AI)
npm run test:integration

# Typechecking, lint, and production builds
cd server && npm run typecheck && npm run build
cd ../client && npm run lint && npm run build
```

---

## Additional Documentation

- [AI_MODEL_CONFIGURATION.md](./AI_MODEL_CONFIGURATION.md) — Free-tier AI model selection, failover, and Groq configuration
- [ENVIRONMENT_VARIABLES.md](./ENVIRONMENT_VARIABLES.md) — Complete frontend and backend variable checklist
- [DEPLOYMENT_GUIDE.md](./DEPLOYMENT_GUIDE.md) — Vercel + Render deployment, smoke testing, and rollback
- [TEST_PLAN.md](./TEST_PLAN.md) — Feature-by-feature test plan
- [TEST_RESULTS.md](./TEST_RESULTS.md) — Actual verified test execution results
