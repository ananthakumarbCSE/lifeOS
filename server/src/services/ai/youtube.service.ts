import { AIAnalysis } from '../../models/AIAnalysis.model';
import { createAppError, type AppError } from '../../middleware/error-handler.middleware';
import { logger } from '../../utils/logger';
import { generateYouTubeRoadmap } from './youtube-ai.service';
import {
  fetchYouTubeTranscript,
  TranscriptError,
  type TranscriptFetchOptions,
} from './youtube-transcript.service';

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

    // 404 is the only oEmbed status that reliably means "video does not exist".
    // 401/403 are also returned for public videos with embedding disabled, so the
    // Innertube player response decides those cases instead.
    if (response.status === 404) {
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

/**
 * Maps precise transcript failure codes to operational HTTP errors with clear,
 * user-facing messages. Rate limiting/blocking is no longer reported as a
 * deleted video (the original production bug).
 */
export function toTranscriptAppError(error: TranscriptError): AppError {
  switch (error.code) {
    case 'UNAVAILABLE':
      return createAppError('This YouTube video is unavailable or has been removed.', 404);
    case 'PRIVATE':
      return createAppError('This YouTube video is private. Only public videos can be processed.', 404);
    case 'AGE_RESTRICTED':
      return createAppError('This YouTube video is age-restricted, so its transcript cannot be retrieved without signing in.', 422);
    case 'CAPTIONS_DISABLED':
      return createAppError('This video does not have captions/transcripts enabled.', 422);
    case 'EMPTY':
      return createAppError('YouTube returned an empty transcript for this video. Please try another video.', 422);
    case 'RATE_LIMITED':
      return createAppError('YouTube is temporarily rate-limiting transcript requests from this server. Please try again in a few minutes.', 503);
    case 'BLOCKED':
      return createAppError('YouTube blocked transcript access from this server. Please try again later.', 503);
    case 'TIMEOUT':
      return createAppError('YouTube did not respond in time while fetching the transcript. Please try again.', 504);
    case 'NETWORK':
    default:
      return createAppError('Could not connect to YouTube to fetch the transcript. Please try again.', 503);
  }
}

export async function fetchCleanedTranscript(
  videoId: string,
  options: TranscriptFetchOptions = {}
): Promise<TranscriptResult> {
  try {
    const result = await fetchYouTubeTranscript(videoId, options);
    if (result.text.length < 40) {
      throw createAppError('This video transcript is too short to generate a meaningful roadmap.', 422);
    }
    return { text: result.text, language: result.language };
  } catch (error) {
    if (error instanceof TranscriptError) {
      logger.error('Failed to fetch YouTube transcript', {
        videoId,
        code: error.code,
        httpStatus: error.httpStatus,
        client: error.client,
        error: error.message,
        environment: process.env.NODE_ENV,
      });
      throw toTranscriptAppError(error);
    }
    throw error;
  }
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
