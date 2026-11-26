import { z } from 'zod';
import { extractYouTubeVideoId } from '../services/ai/youtube.service';

export const brainDumpSchema = z.object({
  text: z.string().min(10, 'Please provide at least 10 characters').max(5000),
});

export const youtubeExtractSchema = z.object({
  url: z
    .string()
    .trim()
    .min(1, 'Valid YouTube URL is required')
    .refine((url) => extractYouTubeVideoId(url) !== null, {
      message: 'Must be a valid YouTube URL (watch, youtu.be, shorts, embed, or live)',
    }),
});

export const approveAnalysisSchema = z.object({
  analysisId: z.string().min(1, 'Analysis ID is required'),
});

export const agentPlanSchema = z.object({
  instruction: z.string().min(10, 'Please provide at least 10 characters').max(2000),
});

export type BrainDumpInput = z.infer<typeof brainDumpSchema>;
export type YouTubeExtractInput = z.infer<typeof youtubeExtractSchema>;
