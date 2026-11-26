import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractYouTubeVideoId,
  decodeHtmlEntities,
  cleanTranscriptText,
} from '../src/services/ai/youtube.service';
import {
  prepareTranscriptForModel,
  parseAndValidateRoadmap,
  isRetryableStatus,
} from '../src/services/ai/youtube-ai.service';
import { youtubeRoadmapZodSchema } from '../src/services/ai/schemas/youtube.schema';
import { youtubeExtractSchema, brainDumpSchema, agentPlanSchema } from '../src/validators/ai.validator';
import { detectDeterministicConflicts } from '../src/services/ai/conflict.service';
import type { IGoal } from '../src/models/Goal.model';
import type { IEvent } from '../src/models/Event.model';

describe('YouTube URL validation & video ID extraction', () => {
  it('extracts video IDs from standard watch, youtu.be, shorts, embed, live, and mobile URLs', () => {
    const cases: Array<[string, string]> = [
      ['https://www.youtube.com/watch?v=aircAruvnKk', 'aircAruvnKk'],
      ['https://youtube.com/watch?feature=shared&v=aircAruvnKk&t=120', 'aircAruvnKk'],
      ['https://m.youtube.com/watch?v=aircAruvnKk', 'aircAruvnKk'],
      ['https://music.youtube.com/watch?v=aircAruvnKk', 'aircAruvnKk'],
      ['https://youtu.be/aircAruvnKk?si=abc123', 'aircAruvnKk'],
      ['https://www.youtube.com/shorts/aircAruvnKk', 'aircAruvnKk'],
      ['https://www.youtube.com/embed/aircAruvnKk', 'aircAruvnKk'],
      ['https://www.youtube.com/live/aircAruvnKk?feature=share', 'aircAruvnKk'],
      ['https://www.youtube-nocookie.com/embed/aircAruvnKk', 'aircAruvnKk'],
    ];
    for (const [url, expected] of cases) {
      assert.equal(extractYouTubeVideoId(url), expected, `Failed for ${url}`);
      assert.equal(youtubeExtractSchema.safeParse({ url }).success, true, `Validator failed for ${url}`);
    }
  });

  it('rejects invalid URLs, non-YouTube domains, and malformed video IDs', () => {
    const invalid = [
      '',
      'not-a-url',
      'https://vimeo.com/123456789',
      'https://www.youtube.com/watch?v=short',
      'https://www.youtube.com/playlist?list=PL12345',
      'https://evil-youtube.com/watch?v=aircAruvnKk',
    ];
    for (const url of invalid) {
      assert.equal(extractYouTubeVideoId(url), null, `Should reject ${url}`);
      assert.equal(youtubeExtractSchema.safeParse({ url }).success, false, `Validator should reject ${url}`);
    }
  });
});

describe('Transcript cleaning and long-transcript sampling', () => {
  it('decodes HTML entities and strips non-speech tags', () => {
    assert.equal(decodeHtmlEntities('We&#39;re learning C++ &amp; &quot;AI&quot;'), `We're learning C++ & "AI"`);
    const cleaned = cleanTranscriptText([
      { text: '[Music] Hello &amp; welcome' },
      { text: 'to ♪♪♪ TypeScript&#39;s type system [Applause]' },
    ]);
    assert.equal(cleaned, `Hello & welcome to TypeScript's type system`);
  });

  it('samples head, middle, and tail of very long transcripts safely', () => {
    const longText = `${'A'.repeat(20000)}${'B'.repeat(20000)}${'C'.repeat(20000)}`;
    const sampled = prepareTranscriptForModel(longText, 10000);
    assert.ok(sampled.length <= 10000, `Expected <= 10000 chars, got ${sampled.length}`);
    assert.ok(sampled.includes('AAAA'), 'Should preserve beginning');
    assert.ok(sampled.includes('BBBB'), 'Should preserve middle');
    assert.ok(sampled.includes('CCCC'), 'Should preserve end');
    assert.ok(sampled.includes('transcript section omitted'), 'Should include omission markers');
  });
});

describe('Zod schema validation for YouTube, Brain Dump, and Agent', () => {
  it('validates and normalizes YouTube roadmap output', () => {
    const valid = youtubeRoadmapZodSchema.safeParse({
      videoTitle: '  Neural Networks Explained  ',
      summary: 'A concise overview of perceptrons and backpropagation.',
      steps: [
        { order: 99, title: 'Understand Perceptrons', description: 'Learn weights and biases', estimatedHours: 1.5 },
        { order: 2, title: 'Backpropagation Math', description: 'Derive gradients', estimatedHours: 2.333 },
      ],
    });
    assert.equal(valid.success, true);
    if (valid.success) {
      assert.equal(valid.data.videoTitle, 'Neural Networks Explained');
      assert.equal(valid.data.steps[0].order, 1);
      assert.equal(valid.data.steps[1].order, 2);
      assert.equal(valid.data.steps[1].estimatedHours, 2.25);
    }
  });

  it('rejects empty or malformed roadmap output', () => {
    assert.equal(youtubeRoadmapZodSchema.safeParse({ videoTitle: 'Test', summary: 'x', steps: [] }).success, false);
    assert.equal(youtubeRoadmapZodSchema.safeParse({ videoTitle: '', summary: 'x', steps: [{ title: 'A' }] }).success, false);
  });

  it('enforces minimum input length for Brain Dump and Agent instructions', () => {
    assert.equal(brainDumpSchema.safeParse({ text: 'short' }).success, false);
    assert.equal(brainDumpSchema.safeParse({ text: 'Build a full-stack TypeScript portfolio app this month' }).success, true);
    assert.equal(agentPlanSchema.safeParse({ instruction: 'too short' }).success, false);
    assert.equal(agentPlanSchema.safeParse({ instruction: 'Break my active goal into three tasks' }).success, true);
  });
});

describe('Deterministic Conflict Detection Engine', () => {
  it('detects overlapping events, <48h heavy deadlines, and weekly workload excess', () => {
    const now = Date.now();
    const in24h = new Date(now + 24 * 60 * 60 * 1000);
    const in36h = new Date(now + 36 * 60 * 60 * 1000);

    const goals = [
      { _id: 'g1', title: 'Capstone Project', deadline: in24h, estimatedHours: 25 } as unknown as IGoal,
      { _id: 'g2', title: 'Algorithms Exam', deadline: in36h, estimatedHours: 25 } as unknown as IGoal,
    ];
    const events = [
      { _id: 'e1', title: 'Design Review', startDate: new Date(now + 3600_000), endDate: new Date(now + 7200_000) } as unknown as IEvent,
      { _id: 'e2', title: 'Team Sync', startDate: new Date(now + 5400_000), endDate: new Date(now + 9000_000) } as unknown as IEvent,
    ];

    const conflicts = detectDeterministicConflicts(goals, events, 6);
    assert.ok(conflicts.some((c) => c.description.includes('Design Review') && c.description.includes('Team Sync')), 'Should detect overlapping events');
    assert.ok(conflicts.some((c) => c.type === 'deadline-overlap' && c.description.includes('48 hours')), 'Should detect <48h deadlines');
    assert.ok(conflicts.some((c) => c.type === 'workload-excess'), 'Should detect weekly workload excess');
  });
});

describe('YouTube AI reliability (JSON parsing, schema errors, 429/503/timeout classification)', () => {
  it('extracts JSON from markdown fences and rejects invalid or incomplete JSON with operational 502', () => {
    const fenced = '```json\n{"summary":"Great overview.","steps":[{"order":1,"title":"Basics","description":"Learn fundamentals","estimatedHours":1.5}]}\n```';
    const parsed = parseAndValidateRoadmap(fenced, 'Fallback Video Title');
    assert.equal(parsed.videoTitle, 'Fallback Video Title');
    assert.equal(parsed.steps.length, 1);

    assert.throws(
      () => parseAndValidateRoadmap('{not valid json'),
      (err: any) => err?.statusCode === 502 && err?.isOperational === true
    );
    assert.throws(
      () => parseAndValidateRoadmap('{"videoTitle":"Only Title","summary":"No steps","steps":[]}'),
      (err: any) => err?.statusCode === 502 && err?.isOperational === true
    );
  });

  it('classifies 429, 503, 504, high-demand, and timeout errors as retryable/failover-eligible', () => {
    assert.equal(isRetryableStatus(429), true);
    assert.equal(isRetryableStatus(503), true);
    assert.equal(isRetryableStatus(504), true);
    assert.equal(isRetryableStatus(undefined, 'Model experiencing high demand'), true);
    assert.equal(isRetryableStatus(undefined, 'request timeout'), true);
    assert.equal(isRetryableStatus(400, 'Bad request'), false);
    assert.equal(isRetryableStatus(401, 'Unauthorized'), false);
  });
});
