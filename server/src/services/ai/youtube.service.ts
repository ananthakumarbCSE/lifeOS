import { AIAnalysis } from '../../models/AIAnalysis.model';
import { createAppError } from '../../middleware/error-handler.middleware';
import { logger } from '../../utils/logger';
import { generateYouTubeRoadmap } from './youtube-ai.service';
import type { FetchParams, TranscriptConfig } from 'youtube-transcript-plus';

export interface RoadmapStep {
  order: number;
  title: string;
  description: string;
  estimatedHours: number;
}

export interface YouTubeExtractionResult {
  analysisId: string;
  videoId: string;
  canonicalUrl: string;
  videoTitle: string;
  summary: string;
  steps: RoadmapStep[];
  aiProvider: 'gemini' | 'groq';
  aiModel: string;
  transcriptLanguage: string;
}

const YOUTUBE_VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/**
 * Extracts and validates an 11-character YouTube video ID from standard watch,
 * youtu.be, Shorts, Embed, Live, mobile, and YouTube Music URLs.
 */
export function extractYouTubeVideoId(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    parsed = new URL(withProtocol);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  let candidate: string | null = null;

  if (host === 'youtu.be') {
    candidate = parsed.pathname.split('/').filter(Boolean)[0] || null;
  } else if (
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtube-nocookie.com'
  ) {
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments[0] === 'watch') {
      candidate = parsed.searchParams.get('v');
    } else if (
      segments.length >= 2 &&
      (segments[0] === 'shorts' || segments[0] === 'embed' || segments[0] === 'live' || segments[0] === 'v')
    ) {
      candidate = segments[1];
    }
  }

  if (!candidate || !YOUTUBE_VIDEO_ID_REGEX.test(candidate)) {
    return null;
  }

  return candidate;
}

export function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

export function cleanTranscriptText(segments: Array<{ text: string }>): string {
  return segments
    .map((s) => decodeHtmlEntities(s.text || ''))
    .join(' ')
    .replace(/\[(?:music|applause|laughter|♪+)\]/gi, ' ')
    .replace(/♪+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface VideoMetadata {
  title?: string;
  authorName?: string;
  unavailable?: boolean;
}

async function fetchVideoMetadata(canonicalUrl: string): Promise<VideoMetadata> {
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`;
    const response = await fetch(oembedUrl, {
      headers: { 'User-Agent': BROWSER_USER_AGENT },
      signal: AbortSignal.timeout(8000),
    });

    if (response.status === 401 || response.status === 403 || response.status === 404) {
      return { unavailable: true };
    }

    if (!response.ok) return {};

    const data = (await response.json()) as { title?: string; author_name?: string };
    return {
      title: data.title?.trim(),
      authorName: data.author_name?.trim(),
    };
  } catch {
    // Non-fatal: continue to transcript extraction even if oEmbed times out
    return {};
  }
}

interface TranscriptResult {
  text: string;
  language: string;
}

function createLoggedFetch(stage: 'watch' | 'player' | 'transcript') {
  return async (params: FetchParams): Promise<Response> => {
    const startedAt = Date.now();

    // Remove query parameters so API keys and tokens are never logged.
    let safeUrl = '[invalid-url]';
    try {
      const url = new URL(params.url);
      safeUrl = `${url.origin}${url.pathname}`;
    } catch {
      // Keep the fallback URL.
    }

    try {
      const response = await fetch(params.url, {
        method: params.method ?? 'GET',
        headers: {
          'User-Agent': params.userAgent ?? BROWSER_USER_AGENT,
          ...(params.lang ? { 'Accept-Language': params.lang } : {}),
          ...(params.headers ?? {}),
        },
        ...(params.body && params.method === 'POST'
          ? { body: params.body }
          : {}),
      });

      logger.info('YouTube transcript HTTP response', {
        stage,
        method: params.method ?? 'GET',
        status: response.status,
        ok: response.ok,
        contentType: response.headers.get('content-type'),
        durationMs: Date.now() - startedAt,
        url: safeUrl,
      });

      return response;
    } catch (error) {
      logger.error('YouTube transcript HTTP request failed', {
        stage,
        method: params.method ?? 'GET',
        url: safeUrl,
        durationMs: Date.now() - startedAt,
        error: error instanceof Error ? error.message : String(error),
      });

      throw error;
    }
  };
}

async function fetchCleanedTranscript(videoId: string): Promise<TranscriptResult> {
  const { fetchTranscript } = await import('youtube-transcript-plus');
  const transcriptConfig: TranscriptConfig = {
    userAgent: BROWSER_USER_AGENT,
    videoFetch: createLoggedFetch('watch'),
    playerFetch: createLoggedFetch('player'),
    transcriptFetch: createLoggedFetch('transcript'),
  };
  // Strategy 1: Prefer English captions first so multilingual videos don't return alphabetical first track (e.g. Arabic)
  try {
    const enSegments = await fetchTranscript(videoId, {
      ...transcriptConfig,
      lang: 'en',
    });
    if (enSegments && enSegments.length > 0) {
      const cleaned = cleanTranscriptText(enSegments);
      if (cleaned.length >= 40) {
        return { text: cleaned, language: enSegments[0]?.lang || 'en' };
      }
    }
  } catch (enError) {
    const msg = enError instanceof Error ? enError.message : String(enError);
    if (isUnavailableVideoError(msg)) {
      throw createAppError('This YouTube video is private, deleted, or unavailable.', 404);
    }
    if (isCaptionsDisabledError(msg)) {
      throw createAppError('This video does not have captions/transcripts enabled.', 422);
    }
    if (isYouTubeBlockedError(msg)) {
      throw createAppError('YouTube temporarily blocked transcript retrieval. Please try again shortly.', 503);
    }
    // Otherwise (e.g. language 'en' not available), fall through to Strategy 2
  }

  // Strategy 2: Auto-detect any available caption track (e.g. non-English lectures)
  try {
    const anySegments = await fetchTranscript(videoId, transcriptConfig);

    if (!anySegments || anySegments.length === 0) {
      throw createAppError('No captions or transcript are available for this video.', 422);
    }

    const cleaned = cleanTranscriptText(anySegments);
    if (cleaned.length < 40) {
      throw createAppError('This video transcript is too short to generate a meaningful roadmap.', 422);
    }

    return { text: cleaned, language: anySegments[0]?.lang || 'unknown' };
  } catch (error) {
    if (error && typeof error === 'object' && 'isOperational' in error) {
      throw error;
    }

    const msg = error instanceof Error ? error.message : String(error);
    logger.error('Failed to fetch YouTube transcript:', {
      videoId,
      error: msg,
      errorName: error instanceof Error ? error.name : typeof error,
      environment: process.env.NODE_ENV,
      stack: error instanceof Error ? error.stack : undefined,
    });

    if (isUnavailableVideoError(msg)) {
      throw createAppError('This YouTube video is private, deleted, or unavailable.', 404);
    }
    if (isYouTubeBlockedError(msg)) {
      throw createAppError('YouTube temporarily blocked transcript retrieval. Please try again shortly.', 503);
    }
    throw createAppError(
      'Could not retrieve video transcript. The video may not have captions available or may restrict transcript access.',
      422
    );
  }
}

function isUnavailableVideoError(message: string): boolean {
  const lower = message.toLowerCase();
  return lower.includes('unavailable') || lower.includes('private') || lower.includes('does not exist');
}

function isCaptionsDisabledError(message: string): boolean {
  const lower = message.toLowerCase();
  return lower.includes('disabled') || lower.includes('no transcripts are available');
}

function isYouTubeBlockedError(message: string): boolean {
  const lower = message.toLowerCase();
  return lower.includes('too many requests') || lower.includes('captcha') || lower.includes('blocked');
}

export async function extractFromYouTube(
  userId: string,
  url: string
): Promise<YouTubeExtractionResult> {
  // Step 1: Validate URL & extract canonical video ID
  const videoId = extractYouTubeVideoId(url);
  if (!videoId) {
    throw createAppError(
      'Invalid YouTube URL. Supported formats: watch, youtu.be, shorts, embed, and live URLs.',
      400
    );
  }

  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;

  // Step 2: Check video availability and title metadata via oEmbed
  const metadata = await fetchVideoMetadata(canonicalUrl);
  if (metadata.unavailable) {
    throw createAppError('This YouTube video is private, deleted, or unavailable.', 404);
  }

  // Step 3: Fetch & clean transcript
  const transcript = await fetchCleanedTranscript(videoId);

  // Step 4: Analyze with dedicated free-tier YouTube AI service
  const aiResult = await generateYouTubeRoadmap({
    transcript: transcript.text,
    videoTitleHint: metadata.title,
    channelName: metadata.authorName,
    transcriptLanguage: transcript.language,
  });

  const videoTitle = metadata.title || aiResult.parsed.videoTitle;

  const analysis = await AIAnalysis.create({
    userId,
    type: 'youtube-extraction',
    inputText: canonicalUrl,
    rawOutput: aiResult.rawText,
    parsedOutput: {
      ...aiResult.parsed,
      videoId,
      canonicalUrl,
      videoTitle,
      aiProvider: aiResult.provider,
      aiModel: aiResult.model,
      transcriptLanguage: transcript.language,
    },
    validationStatus: 'pending',
    tokenUsage: aiResult.tokenUsage,
  });

  return {
    analysisId: analysis._id.toString(),
    videoId,
    canonicalUrl,
    videoTitle,
    summary: aiResult.parsed.summary,
    steps: aiResult.parsed.steps,
    aiProvider: aiResult.provider,
    aiModel: aiResult.model,
    transcriptLanguage: transcript.language,
  };
}
