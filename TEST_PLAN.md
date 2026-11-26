# LifeOS Test Plan

## Scope
Covers all core LifeOS backend services, API contracts, database persistence, authentication/security controls, upgraded YouTube Action Extractor, Agentic AI workflows, and production deployment readiness.

| Test ID | Feature | Description | Prerequisites | Execution Steps | Expected Result |
|---|---|---|---|---|---|
| AUTH-01 | Authentication | User registration & login | Running server + MongoDB | `POST /api/auth/register`, `POST /api/auth/login` | Returns `201`/`200`, JWT `accessToken`, and `HttpOnly` `refreshToken` cookie |
| AUTH-02 | Authentication | Invalid credentials rejected | Registered user | `POST /api/auth/login` with wrong password | Returns `401` with generic error message |
| AUTH-03 | Auth Security | Refresh Token Rotation (RTR) | Valid refresh cookie | `POST /api/auth/refresh` with initial cookie | Returns `200`, new `accessToken`, and rotated `refreshToken` cookie |
| AUTH-04 | Auth Security | Reuse detection & family revocation | Rotated refresh token | Replay old `refreshToken`, then try newer `refreshToken` | Both return `401`; entire token family deleted in MongoDB |
| AUTH-05 | Auth Security | Protected route enforcement | No token | `GET /api/goals` without `Authorization` header | Returns `401` |
| DB-01 | Data Isolation | Cross-user CRUD isolation | Two users (A and B) | User B attempts `GET`/`DELETE` on User A's goal | Returns `404`; User A's data untouched |
| CAN-01 | Visual Canvas | Node/edge CRUD & position persistence | Authenticated user | Create goal/task/project/event/connection, `PATCH /api/canvas/positions`, reload `GET /api/canvas` | Updated positions, explicit edges, and derived edges persist |
| BD-01 | Brain Dump | Natural-language extraction & approval | Authenticated user + AI key | `POST /api/ai/brain-dump`, then `POST /api/ai/brain-dump/approve`, then repeat approve | Preview returned; approval creates goals/tasks; duplicate approval returns `400` |
| CONF-01 | Conflict Engine | Deterministic & AI conflict detection | Overlapping events + <48h heavy goals | Run `detectDeterministicConflicts` & `POST /api/ai/conflicts/detect` | Flags overlapping events, <48h deadlines, workload excess, and persists `Conflict` docs |
| YT-01 | YouTube Extractor | URL validation (watch, youtu.be, shorts, embed, live) | Unit test runner | Validate valid/invalid URLs with `extractYouTubeVideoId` & Zod | All supported formats extract 11-char ID; invalid/non-YT URLs rejected (`400`) |
| YT-02 | YouTube Extractor | Private/unavailable video handling | Running server | `POST /api/ai/youtube/extract` with nonexistent ID `AAAAAAAAAAA` | Returns `404` operational error via oEmbed check |
| YT-03 | YouTube Extractor | Short educational video (English preference) | Running server + AI key | Extract `aircAruvnKk`, approve to canvas, re-extract & re-approve | English transcript used, roadmap generated & validated, canvas goal/tasks/`depends-on` edges created, duplicate approve returns `409` |
| YT-04 | YouTube Extractor | Long 4+ hour tutorial (embed URL) | Running server + AI key | Extract `https://www.youtube.com/embed/rfscVS0vtbw` | Smart head/middle/tail sampling succeeds and produces structured roadmap |
| WK-01 | Weekly Planning | 7-day schedule within daily hour cap | Authenticated user + goals/tasks | `POST /api/ai/weekly/generate` | Returns structured weekly plan with every day `<= workHoursPerDay` |
| AG-01 | Agentic AI | Plan generation, approval gate, tool execution, memory & runs | Authenticated user + goal | `POST /api/ai/agent/plan` -> verify 0 pre-approval mutations -> `POST /api/ai/agent/execute` -> repeat execute -> `GET /api/ai/agent/runs` & `/memory` | Plan persisted (`planned`), approval executes `create_task`/`update_task`, DB mutated, duplicate execute returns `400`, runs & memories persisted |
| AG-02 | Agentic AI | Autonomous background monitor | Monitoring enabled + soon-due task | Invoke `runAgentMonitor()` | Creates `trigger: 'monitor'` `AgentRun` (`planned`) with zero unapproved task mutations |
| PROD-01 | Deployment | Frontend & backend production builds + live smoke test | Node.js + network | `server` `typecheck`/`build`, `client` `lint`/`build`, non-destructive browser check on Vercel + Render health | Zero build errors; live Vercel UI and Render `/api/health` return `200` |
