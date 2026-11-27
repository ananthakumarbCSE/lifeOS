import { GoogleGenAI } from '@google/genai';
import { getEnv } from '../../config/environment';
import { logger } from '../../utils/logger';

let aiClient: GoogleGenAI | null = null;

function getClient(): GoogleGenAI {
  if (!aiClient) {
    const { GEMINI_API_KEY } = getEnv();
    aiClient = new GoogleGenAI({ apiKey: GEMINI_API_KEY });
  }
  return aiClient;
}

export interface GeminiRequest {
  prompt: string;
  systemInstruction?: string;
  responseSchema?: Record<string, unknown>;
  /**
   * When true, uses native JSON mode (`responseMimeType: 'application/json'`) without
   * attaching the OpenAPI `responseSchema` FSM. This avoids Gemini Flash-Lite's
   * constrained-decoding repetition bug on schemas with many optional properties,
   * while the caller validates the parsed JSON with Zod.
   */
  useJsonModeWithoutSchema?: boolean;
}

export interface GeminiResponse {
  text: string;
  parsed: Record<string, unknown> | null;
  tokenUsage: { input: number; output: number };
}

export async function generateStructuredOutput(request: GeminiRequest): Promise<GeminiResponse> {
  const client = getClient();
  const { GEMINI_MODEL } = getEnv();

  const modelsToTry = Array.from(
    new Set([
      GEMINI_MODEL,
      'gemini-3.5-flash-lite',
      'gemini-3.1-flash-lite-preview',
      'gemini-3-flash-preview',
    ])
  );

  const isJsonOutput = Boolean(request.responseSchema || request.useJsonModeWithoutSchema);
  const config: Record<string, unknown> = {
    systemInstruction: request.systemInstruction || 'You are a helpful productivity and planning assistant.',
    responseMimeType: isJsonOutput ? 'application/json' : 'text/plain',
    ...(request.responseSchema && !request.useJsonModeWithoutSchema
      ? { responseSchema: request.responseSchema }
      : {}),
    maxOutputTokens: 4096,
  };

  let lastError: unknown = null;

  for (const model of modelsToTry) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const response = await withTimeout(
          client.models.generateContent({
            model,
            contents: request.prompt,
            config,
          }),
          20000
        );

        const text = response.text || '';
        let parsed: Record<string, unknown> | null = null;

        if (isJsonOutput) {
          try {
            const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
            parsed = JSON.parse(cleaned);
          } catch (parseError) {
            logger.error(`Failed to parse Gemini JSON response (${model}):`, parseError);
            logger.debug('Raw response:', text.slice(0, 500));
            if (attempt === 0) {
              logger.warn(`Retrying structured output on ${model} after JSON parse failure.`);
              await new Promise((resolve) => setTimeout(resolve, 500));
              continue;
            }
            break; // Fail over to next model
          }
        }

        const tokenUsage = {
          input: response.usageMetadata?.promptTokenCount || 0,
          output: response.usageMetadata?.candidatesTokenCount || 0,
        };

        return { text, parsed, tokenUsage };
      } catch (error) {
        lastError = error;
        const candidate = error as { status?: number; code?: number; message?: string };
        const status = candidate?.status || candidate?.code;

        // On 429 quota/rate-limit, 503 high demand, 404 unavailable, or 504 timeout -> fail over immediately to next free-tier model
        if (status === 429 || status === 404 || status === 503 || status === 504) {
          logger.warn(`Gemini model ${model} unavailable (${status}); failing over to next free-tier model.`);
          break;
        }

        if (!isTransientGeminiError(error) || attempt === 1) {
          break;
        }

        logger.warn(`Gemini API (${model}) transient error; retrying once.`);
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }
  }

  logger.error('Gemini API call failed across all free-tier models:', lastError);
  const serviceError = new Error('AI service is temporarily busy. Please try again in a moment.') as Error & {
    statusCode?: number;
    isOperational?: boolean;
  };
  serviceError.statusCode = 503;
  serviceError.isOperational = true;
  throw serviceError;
}

function isTransientGeminiError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { status?: number; code?: number; message?: string };
  return candidate.status === 429 || candidate.status === 500 || candidate.status === 502 || candidate.status === 503 || candidate.status === 504 ||
    candidate.code === 429 || candidate.code === 500 || candidate.code === 502 || candidate.code === 503 || candidate.code === 504 ||
    Boolean(candidate.message?.includes('high demand')) ||
    Boolean(candidate.message?.includes('timed out'));
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      const err = new Error('Gemini request timed out') as Error & { status?: number };
      err.status = 504;
      reject(err);
    }, timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
