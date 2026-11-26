# LifeOS Environment Variables Checklist

> Never commit real `.env` or `.env.local` files to Git. Keep API keys exclusively on the backend.

## Backend (`server/.env` locally, Render Environment in production)

| Variable | Purpose | Mandatory | Local | Production |
|---|---|---|---|---|
| `NODE_ENV` | Runtime mode (`development`, `production`, `test`) | Yes | `development` | `production` |
| `PORT` | Express HTTP port | No (default `5000`) | `5000` | Provided by Render |
| `MONGODB_URI` | MongoDB Atlas connection string | **Yes** | Required | Required |
| `JWT_ACCESS_SECRET` | Signing secret for 15m access JWTs (min 32 chars) | **Yes** | Required | Required |
| `JWT_REFRESH_SECRET` | Signing secret for 7d refresh JWTs (min 32 chars) | **Yes** | Required | Required |
| `JWT_ACCESS_EXPIRY` | Access token lifetime | No (default `15m`) | `15m` | `15m` |
| `JWT_REFRESH_EXPIRY_DAYS` | Refresh token lifetime in days | No (default `7`) | `7` | `7` |
| `GEMINI_API_KEY` | Free-tier Google AI Studio API key | **Yes** | Required | Required |
| `GEMINI_MODEL` | Primary Gemini model for core AI features | No (default `gemini-2.5-flash`) | `gemini-2.5-flash` | `gemini-2.5-flash` |
| `YOUTUBE_AI_PROVIDER` | Dedicated YouTube AI provider (`gemini` or `groq`) | No (default `gemini`) | `gemini` | `gemini` or `groq` |
| `YOUTUBE_AI_MODEL` | Primary Gemini model for YouTube extraction | No (default `gemini-3.8-flash`) | `gemini-3.8-flash` | `gemini-3.8-flash` |
| `YOUTUBE_AI_FALLBACK_MODELS` | Comma-separated free-tier Gemini fallbacks on 503/429 | No | `gemini-3.5-flash-lite,gemini-3-flash-preview,gemini-2.5-flash` | Same |
| `YOUTUBE_AI_TIMEOUT_MS` | Timeout in ms for YouTube AI requests | No (default `45000`) | `45000` | `45000` |
| `GROQ_API_KEY` | Optional free-tier Groq API key (for `YOUTUBE_AI_PROVIDER=groq`) | Only if `groq` | Optional | Optional |
| `GROQ_YOUTUBE_MODEL` | Groq free-tier model ID | No (default `llama-3.3-70b-versatile`) | `llama-3.3-70b-versatile` | `llama-3.3-70b-versatile` |
| `AGENT_MONITOR_INTERVAL_MS` | Background due-task agent monitor interval (`0` = disabled) | No (default `0`) | `0` | `0` or `900000` |
| `AGENT_MONITOR_LOOKAHEAD_HOURS` | Due-task lookahead window for agent monitor | No (default `24`) | `24` | `24` |
| `CLIENT_URL` | Allowed CORS origin(s), single URL or comma-separated | **Yes** | `http://localhost:3000` | `https://life-os-hia8.vercel.app` |
| `RATE_LIMIT_WINDOW_MS` | Global rate-limit window (ms) | No (default `900000`) | `900000` | `900000` |
| `RATE_LIMIT_MAX_REQUESTS` | Max requests per IP per window | No (default `100`) | `100` | `100` |

## Frontend (`client/.env.local` locally, Vercel Environment in production)

| Variable | Purpose | Mandatory | Local | Production |
|---|---|---|---|---|
| `NEXT_PUBLIC_API_URL` | Base URL for Axios API client | Recommended | `http://localhost:5000/api` | `/api` (uses Next.js rewrite proxy; also default in prod build) |
| `BACKEND_API_URL` | Target origin for Next.js `/api/:path*` rewrite | No (default `https://lifeos-api-qnfy.onrender.com`) | Not needed | `https://lifeos-api-qnfy.onrender.com` |
