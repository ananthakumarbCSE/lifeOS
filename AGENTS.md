# LifeOS Monorepo Agent Guide

This repository contains the LifeOS product as a monorepo with two main parts:

- `client/` — Next.js 16 app with TypeScript, Zustand, React Flow, and the dashboard UI
- `server/` — Express + TypeScript API with MongoDB, JWT auth, and Gemini AI integrations

## Project overview

LifeOS is an AI-powered planning and execution system for turning goals into structured roadmaps, task plans, conflicts, and weekly scheduling. The app is built around a visual canvas and AI-assisted planning flows.

## Working rules

- Prefer targeted, minimal changes that match the existing architecture and naming conventions.
- Keep frontend and backend concerns separated; do not mix client-only and server-only logic.
- Preserve TypeScript types and validation patterns already used in the codebase.
- Do not add hardcoded secrets or expose environment variables in code or logs.
- Follow the existing folder conventions under `client/src` and `server/src`.
- If a task spans both sides, update both the API contract and the consuming UI behavior together.

## Key commands

Frontend:
```bash
cd client
npm install
npm run dev
npm run build
npm run lint
```

Backend:
```bash
cd server
npm install
npm run dev
npm run build
npm run typecheck
```

## Environment setup

The server expects environment variables such as:

```env
PORT=5000
MONGODB_URI=your-mongodb-connection-string
JWT_ACCESS_SECRET=your-access-secret
JWT_REFRESH_SECRET=your-refresh-secret
GEMINI_API_KEY=your-gemini-api-key
GEMINI_MODEL=gemini-2.5-flash
CLIENT_URL=http://localhost:3000
```

Create the `.env` file in `server/` before running the API.

## File guidance

- Frontend app entry and routes live in `client/src/app`.
- Reusable UI is in `client/src/components`.
- Feature-specific logic lives under `client/src/features`.
- State and client-side API wrappers live under `client/src/store` and `client/src/lib`.
- Server routes, controllers, services, models, and middleware are in `server/src`.
- Validation and auth logic should remain consistent with the existing patterns in `server/src/validators`, `server/src/middleware`, and `server/src/services`.

## Before making changes

1. Read the relevant local files, not just the task description.
2. Check whether the same pattern already exists in nearby files.
3. Do the smallest change that addresses the root cause.
4. Validate with the most relevant command for the area being edited.

## Notes for AI agents

- Treat the repo as a real production app, not a toy exercise.
- Respect existing conventions and avoid unnecessary refactors.
- When unsure, prefer reading the nearest existing implementation before creating a new pattern.

This file is the primary repo-level instruction source. Related project context may also live in `README.md` and `client/AGENTS.md`.
