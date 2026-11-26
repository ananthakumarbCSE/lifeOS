import { GoogleGenAI } from '@google/genai';
import { getEnv } from '../../config/environment';
import { createAppError } from '../../middleware/error-handler.middleware';
import { logger } from '../../utils/logger';
import {
  youtubeRoadmapSchema,
  youtubeRoadmapZodSchema,
  type ValidatedYouTubeRoadmap,
} from './schemas/youtube.schema';

export interface YouTubeAIGenerationInput {
  transcript: string;
  videoTitleHint?: string;
  channelName?: string;
  transcriptLanguage?: string;
}

export interface YouTubeAIGenerationResult {
  parsed: ValidatedYouTubeRoadmap;
  rawText: string;
  tokenUsage: { input: number; output: number };
  provider: 'gemini' | 'groq';
  model: string;
}

const SYSTEM_INSTRUCTION =
  'You are an expert educational content analyzer. Create structured, actionable learning roadmaps from YouTube video transcripts. Always respond with valid JSON matching the requested schema. Be realistic with practice/study time estimates, not just video watch time. Always write the output in clear English even if the transcript is in another language.';

const GROQ_CHAT_COMPLETIONS_URL = 'https://api.groq.com/openai/v1/chat/completions';

let geminiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  if (!geminiClient) {
    const { GEMINI_API_KEY } = getEnv();
    geminiClient = new GoogleGenAI({ apiKey: GEMINI_API_KEY });
  }
  return geminiClient;
}

/**
 * Safely prepares long transcripts so key sections from the beginning, middle,
 * and end of long lectures are preserved within the provider's free-tier limits.
 */
export function prepareTranscriptForModel(transcript: string, maxChars: number): string {
  const cleaned = transcript.trim();
  if (cleaned.length <= maxChars) return cleaned;

  const marker = '\n\n[... transcript section omitted for length ...]\n\n';
  const budget = Math.max(1000, maxChars - marker.length * 2);
  const headSize = Math.floor(budget * 0.45);
  const midSize = Math.floor(budget * 0.3);
  const tailSize = budget - headSize - midSize;

  const midStart = Math.max(headSize, Math.floor((cleaned.length - midSize) / 2));
  const head = cleaned.slice(0, headSize).trimEnd();
  const middle = cleaned.slice(midStart, midStart + midSize).trim();
  const tail = cleaned.slice(cleaned.length - tailSize).trimStart();

  return `${head}${marker}${middle}${marker}${tail}`;
}

function buildYouTubePrompt(input: YouTubeAIGenerationInput, maxChars: number): string {
  const preparedTranscript = prepareTranscriptForModel(input.transcript, maxChars);
  const metaLines: string[] = [];
  if (input.videoTitleHint) metaLines.push(`Video title: ${input.videoTitleHint}`);
  if (input.channelName) metaLines.push(`Channel: ${input.channelName}`);
  if (input.transcriptLanguage && input.transcriptLanguage !== 'en') {
    metaLines.push(`Transcript language: ${input.transcriptLanguage} (translate concepts into English)`);
  }

  return `Analyze this YouTube video transcript and create a structured learning roadmap.
${metaLines.length > 0 ? `\nVideo metadata:\n${metaLines.join('\n')}\n` : ''}
Requirements:
- Return a JSON object with exact keys: "videoTitle" (string), "summary" (string, 2-4 concise sentences), and "steps" (array of 3 to 10 ordered learning steps).
- Each step object MUST have exact keys:
  - "order": integer starting at 1
  - "title": concise, actionable title (max 120 chars)
  - "description": concrete description of what the learner should study and practice (max 400 chars)
  - "estimatedHours": realistic number of hours for learning and hands-on practice (between 0.5 and 20)
- Order steps logically from foundational to advanced.
- Base every step strictly on concepts actually covered in the transcript.

Transcript:
"""
${preparedTranscript}
"""`;
}

export function parseAndValidateRoadmap(rawText: string, fallbackTitle?: string): ValidatedYouTubeRoadmap {
  const trimmed = rawText.trim();
  const jsonText = extractJsonObject(trimmed);

  let rawParsed: unknown;
  try {
    rawParsed = JSON.parse(jsonText);
  } catch (err) {
    logger.error('YouTube AI returned invalid JSON:', { err, sample: trimmed.slice(0, 300) });
    throw createAppError('AI returned an invalid roadmap format. Please try again.', 502);
  }

  if (
    rawParsed &&
    typeof rawParsed === 'object' &&
    !('videoTitle' in rawParsed) &&
    fallbackTitle
  ) {
    (rawParsed as Record<string, unknown>).videoTitle = fallbackTitle;
  }

  const validated = youtubeRoadmapZodSchema.safeParse(rawParsed);
  if (!validated.success) {
    logger.error('YouTube AI output failed schema validation:', {
      issues: validated.error.issues,
    });
    throw createAppError('AI generated an incomplete roadmap. Please try again.', 502);
  }

  return validated.data;
}

function extractJsonObject(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) return fenced[1].trim();

  const firstBrace = text.indexOf('{');
  const lastBrace = text.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return text.slice(firstBrace, lastBrace + 1);
  }
  return text;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(createAppError(`${label} timed out after ${Math.round(timeoutMs / 1000)}s. Please try again.`, 504));
    }, timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function isRetryableStatus(status?: number, message?: string): boolean {
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const lower = (message || '').toLowerCase();
  return (
    lower.includes('high demand') ||
    lower.includes('rate limit') ||
    lower.includes('temporarily unavailable') ||
    lower.includes('timeout') ||
    lower.includes('econnreset')
  );
}

async function callGroq(
  input: YouTubeAIGenerationInput,
  model: string,
  apiKey: string,
  timeoutMs: number
): Promise<YouTubeAIGenerationResult> {
  // Keep prompt safely under Groq's 12,000 TPM free-tier ceiling (~6,000 input tokens max)
  const prompt = buildYouTubePrompt(input, 20000);
  const maxAttempts = 2;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(GROQ_CHAT_COMPLETIONS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.3,
          max_tokens: 2048,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: SYSTEM_INSTRUCTION },
            { role: 'user', content: prompt },
          ],
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const bodyText = await response.text().catch(() => '');
        const retryAfterSec = Number(response.headers.get('retry-after') || '0');

        if (response.status === 429 && attempt < maxAttempts - 1) {
          const waitMs = Math.min(5000, Math.max(1000, retryAfterSec * 1000 || 1500));
          logger.warn(`Groq rate-limited (429); retrying in ${waitMs}ms...`);
          await new Promise((r) => setTimeout(r, waitMs));
          continue;
        }

        if (isRetryableStatus(response.status, bodyText) && attempt < maxAttempts - 1) {
          await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
          continue;
        }

        const errMsg =
          response.status === 429
            ? 'YouTube AI rate limit reached. Please wait a minute and try again.'
            : `Groq API error (${response.status})`;
        throw createAppError(errMsg, response.status === 429 ? 429 : 503);
      }

      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };

      const rawText = data.choices?.[0]?.message?.content || '';
      const parsed = parseAndValidateRoadmap(rawText, input.videoTitleHint);

      return {
        parsed,
        rawText,
        tokenUsage: {
          input: data.usage?.prompt_tokens || 0,
          output: data.usage?.completion_tokens || 0,
        },
        provider: 'groq',
        model,
      };
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw createAppError('YouTube AI request timed out. Please try again.', 504);
      }
      if (attempt === maxAttempts - 1) throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  throw createAppError('YouTube AI service is temporarily unavailable.', 503);
}

async function callGeminiModel(
  input: YouTubeAIGenerationInput,
  model: string,
  timeoutMs: number
): Promise<YouTubeAIGenerationResult> {
  const client = getGeminiClient();
  // Gemini Flash free tier supports 1M context; 36,000 chars (~9k tokens) covers full tutorials cleanly
  const prompt = buildYouTubePrompt(input, 36000);

  const response = await withTimeout(
    client.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: youtubeRoadmapSchema,
        maxOutputTokens: 2048,
        temperature: 0.3,
      },
    }),
    timeoutMs,
    `YouTube AI (${model})`
  );

  const rawText = response.text || '';
  const parsed = parseAndValidateRoadmap(rawText, input.videoTitleHint);

  return {
    parsed,
    rawText,
    tokenUsage: {
      input: response.usageMetadata?.promptTokenCount || 0,
      output: response.usageMetadata?.candidatesTokenCount || 0,
    },
    provider: 'gemini',
    model,
  };
}

export async function generateYouTubeRoadmap(
  input: YouTubeAIGenerationInput
): Promise<YouTubeAIGenerationResult> {
  const env = getEnv();
  const timeoutMs = Math.max(10000, Math.min(env.YOUTUBE_AI_TIMEOUT_MS, 90000));

  // Primary path: Groq free-tier Llama 3.3 70B when explicitly selected and configured
  if (env.YOUTUBE_AI_PROVIDER === 'groq' && env.GROQ_API_KEY) {
    try {
      return await callGroq(input, env.GROQ_YOUTUBE_MODEL, env.GROQ_API_KEY, timeoutMs);
    } catch (groqError) {
      logger.warn('Groq YouTube AI failed; falling back to Gemini free-tier chain.', {
        error: groqError instanceof Error ? groqError.message : String(groqError),
      });
    }
  }

  // Gemini free-tier upgraded Flash chain (primary: gemini-3.8-flash, fallbacks on 503/429 spikes)
  const fallbackList = env.YOUTUBE_AI_FALLBACK_MODELS.split(',')
    .map((m) => m.trim())
    .filter(Boolean);
  const modelsToTry = Array.from(new Set([env.YOUTUBE_AI_MODEL, ...fallbackList]));

  let lastError: unknown = null;

  const perAttemptTimeoutMs = Math.min(timeoutMs, 20000);

  for (const model of modelsToTry) {
    try {
      const result = await callGeminiModel(input, model, perAttemptTimeoutMs);
      logger.info(`YouTube roadmap generated via ${result.provider}:${result.model}`);
      return result;
    } catch (error) {
      lastError = error;
      const errObj = error as { status?: number; code?: number; statusCode?: number; message?: string };
      const status = errObj?.status || errObj?.code || errObj?.statusCode;

      if (status === 502 || status === 404 || isRetryableStatus(status, errObj?.message)) {
        logger.warn(`YouTube AI model ${model} unavailable (${status || 'error'}); failing over to next free-tier model.`);
        continue;
      }

      throw error;
    }
  }

  logger.error('All YouTube AI models failed:', lastError);
  const lastStatus = (lastError as { status?: number; statusCode?: number })?.status ||
    (lastError as { statusCode?: number })?.statusCode;

  if (lastStatus === 429) {
    throw createAppError('AI rate limit reached for YouTube extraction. Please wait a minute and try again.', 429);
  }
  throw createAppError('YouTube AI service is temporarily busy. Please try again in a moment.', 503);
}
