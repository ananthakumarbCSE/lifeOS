import { z } from 'zod';

export const youtubeRoadmapSchema = {
  type: 'object' as const,
  properties: {
    videoTitle: { type: 'string' as const },
    summary: { type: 'string' as const, description: 'Brief summary of the video content' },
    steps: {
      type: 'array' as const,
      items: {
        type: 'object' as const,
        properties: {
          order: { type: 'integer' as const },
          title: { type: 'string' as const, description: 'Concise name for this learning step' },
          description: { type: 'string' as const, description: 'What this step covers and what to learn' },
          estimatedHours: { type: 'number' as const, description: 'Estimated hours to learn/practice this topic' },
        },
        required: ['order', 'title', 'description', 'estimatedHours'],
      },
    },
  },
  required: ['videoTitle', 'summary', 'steps'],
};

const rawStepZodSchema = z.object({
  order: z.coerce.number().int().min(1).optional(),
  title: z.string().trim().min(1).max(300),
  description: z.string().trim().max(2000).default(''),
  estimatedHours: z.coerce.number().finite().min(0.25).max(100).default(1),
});

export const youtubeRoadmapZodSchema = z
  .object({
    videoTitle: z.string().trim().min(1).max(300),
    summary: z.string().trim().min(1).max(2000),
    steps: z.array(rawStepZodSchema).min(1).max(15),
  })
  .transform((data) => ({
    videoTitle: data.videoTitle.slice(0, 300),
    summary: data.summary.slice(0, 2000),
    steps: data.steps.map((step, index) => ({
      order: index + 1,
      title: step.title.slice(0, 200),
      description: step.description.slice(0, 1000),
      estimatedHours: Math.round(Math.max(0.25, Math.min(step.estimatedHours, 100)) * 4) / 4,
    })),
  }));

export type ValidatedYouTubeRoadmap = z.infer<typeof youtubeRoadmapZodSchema>;
