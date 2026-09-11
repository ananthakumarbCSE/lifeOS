# Full Verification Unblock Guide

This guide explains how to unblock full end-to-end verification for the LifeOS monorepo and confirm the app works as a real deployed product rather than only building cleanly.

## 1) Confirm the repo state

The project is split into:

- client/ — Next.js app
- server/ — Express + TypeScript API

Before runtime verification, make sure the following are true:

- dependencies installed in both folders
- server .env file exists
- MongoDB connection is reachable
- JWT secrets exist
- Gemini API key exists

## 2) Install dependencies

Run these in the repo root or in each directory:

```bash
cd client
npm install

cd ../server
npm install
```

If dependencies are already installed, verify that the lockfiles and node_modules are present and not stale.

## 3) Create the required server environment file

The backend currently requires a real .env file in the server folder. The last verification attempt showed that this file is missing, which blocks startup and real API validation.

Create `server/.env` with values like:

```env
PORT=5000
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/lifeos
JWT_ACCESS_SECRET=replace-with-long-random-secret
JWT_REFRESH_SECRET=replace-with-long-random-secret
GEMINI_API_KEY=your-google-gemini-key
GEMINI_MODEL=gemini-2.5-flash
CLIENT_URL=http://localhost:3000
NODE_ENV=development
```

Important:

- never commit the real secrets
- use a dev database instead of production data
- make sure MONGODB_URI points to a reachable database

## 4) Start the server correctly

Run the server from the correct directory:

```bash
cd server
npm run dev
```

Expected result:

- Express app boots
- MongoDB connects
- auth endpoints become live
- AI routes are available

If the server fails to start, check:

- missing .env values
- invalid MongoDB URI
- JWT secret length or format
- Gemini key permissions

## 5) Start the frontend

Open a second terminal and start the client:

```bash
cd client
npm run dev
```

Expected result:

- app starts on localhost:3000
- auth pages load
- canvas and dashboard pages render
- API calls hit the backend

## 6) Validate the actual user flows

Do not stop at build success. Full verification should confirm real behavior.

### Auth flow

1. open /register
2. create a user account
3. check API response and DB persistence
4. verify redirect to canvas
5. log out and log back in

Check:

- JWT issuance
- refresh flow
- protected routes
- session persistence

### Canvas flow

1. load dashboard/canvas
2. confirm nodes appear
3. drag nodes and verify position persistence
4. create a connection
5. confirm backend stores the relationship

Check:

- positions save through /canvas/positions
- edges persist in storage
- the canvas does not break when empty or partially populated

### AI flow

Verify the main AI features:

- brain dump analysis
- YouTube transcript extraction
- conflict detection
- weekly planning
- Eisenhower classification

Check:

- request succeeds without 500s
- schema matches backend expectations
- AI response is parsed correctly
- data is written to the correct database models

### Progress flow

1. load /progress
2. confirm analytics appear
3. trigger conflict detection
4. confirm conflicts update in the UI
5. resolve a conflict and verify state changes

## 7) Use the correct verification commands

Run these checks after configuring env and starting the app:

```bash
cd client
npm run build
npm run lint

cd ../server
npm run build
npm run typecheck
```

Then validate runtime behavior in the browser with the real app:

- login
- canvas interactions
- AI actions
- progress analytics
- database-backed persistence

## 8) Common blockers to watch for

### Missing environment

This is the main blocker right now. Without `server/.env`, the server cannot boot reliably.

### Invalid MongoDB connection

If MongoDB is unreachable, auth and persistence flows fail.

### AI provider configuration

Gemini requests fail if the API key is invalid, missing, or rate-limited.

### Frontend/backend contract mismatch

If the client calls a route that the server does not return in the expected shape, UI actions break even if the app builds.

### Stale server state

If you change a route, validator, or model, restart the server before retesting.

## 9) Recommended verification checklist

Use this sequence for a clean full verification pass:

1. install dependencies
2. create server/.env
3. start server
4. start client
5. register or login
6. open canvas
7. create or import data
8. test AI actions
9. verify progress dashboard
10. confirm API responses and database records
11. check build and lint again

## 10) Final outcome target

Full verification is considered successful only when all of the following are true:

- backend boots without crashing
- frontend loads and authenticates
- AI routes return valid structured data
- database persistence works for goals, tasks, and related entities
- canvas interactions save positions and connections
- dashboard data reflects real server data
- no major console errors or route failures remain

If any one of these fails, the app is not yet fully verified.
