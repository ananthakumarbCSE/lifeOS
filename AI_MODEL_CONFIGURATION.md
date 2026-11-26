# LifeOS AI Model Configuration

## 1. YouTube Action Extractor AI Upgrade

### Previous Implementation
- Coupled directly to `gemini.client.ts` using `gemini-2.5-flash` (which has a strict 20 requests/day free-tier cap).
- Blindly truncated transcripts at 8,000 characters, did not prefer English captions, did not decode HTML entities, did not validate output with Zod, and threw raw `500` errors on transcript failures.

### Dedicated Replacement Service (`server/src/services/ai/youtube-ai.service.ts`)
YouTube roadmap extraction now uses a dedicated, zero-extra-dependency AI service supporting **two genuinely free-tier providers** (no credit card or paid billing required):

| Provider | Model | Free Tier Verification | Context / Limits | When Used |
|---|---|---|---|---|
| **Google Gemini API (Default)** | `gemini-3.8-flash` with automatic free-tier failover (`gemini-3.5-flash-lite`, `gemini-3-flash-preview`, `gemini-2.5-flash`) | Officially free via [Google AI Studio](https://aistudio.google.com/) with no credit card required | 1M input tokens / 65K output tokens; native JSON schema mode | Default (`YOUTUBE_AI_PROVIDER=gemini`), uses existing `GEMINI_API_KEY` |
| **Groq API (Optional)** | `llama-3.3-70b-versatile` | Officially free developer tier via [Groq Console](https://console.groq.com/) with no credit card required | 128K context; 30 RPM / 1,000 RPD / 12,000 TPM / 100,000 TPD; ~280 tok/s; JSON object mode | Enabled when `YOUTUBE_AI_PROVIDER=groq` and `GROQ_API_KEY` is set; falls back to Gemini free chain on rate limit |

### Why This Architecture Was Selected
- **Resilience to Free-Tier Spikes**: Live testing showed `gemini-3.8-flash` experiences periodic `503` high-demand spikes and `gemini-2.5-flash` has a 20 RPD free cap. Fast failover (`20s` per-model timeout) to `gemini-3.5-flash-lite` delivered consistent 3–10 second structured JSON responses across both short videos and 4+ hour tutorials.
- **Zero Extra Dependencies**: Groq uses Node's native `fetch` against `https://api.groq.com/openai/v1/chat/completions`.
- **Long-Transcript Safety**: Smart head (45%) + middle (30%) + tail (25%) sampling preserves the full structure of multi-hour lectures within each provider's free-tier token ceiling (36,000 chars for Gemini, 20,000 chars for Groq).
- **Strict Zod Validation**: `youtubeRoadmapZodSchema` validates, normalizes ordering, clamps hours, and enforces Mongoose field length limits.

---

## 2. Core LifeOS AI Features (`server/src/services/ai/gemini.client.ts`)
Brain Dump, Eisenhower Matrix, Conflict Detection, Weekly Planning, and Agentic AI continue using `GEMINI_MODEL` (default `gemini-2.5-flash`) with `maxOutputTokens: 8192`, `temperature: 0.2`, 30s timeouts, JSON retry, and automatic free-tier failover (`gemini-3.5-flash-lite` -> `gemini-3.1-flash-lite-preview` -> `gemini-3-flash-preview`) if `gemini-2.5-flash` hits its 20 RPD free-tier quota.
