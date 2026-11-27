import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractYouTubeVideoId,
  decodeHtmlEntities,
  cleanTranscriptText,
  toTranscriptAppError,
  fetchCleanedTranscript,
} from '../src/services/ai/youtube.service';
import {
  fetchYouTubeTranscript,
  selectCaptionTrack,
  parseTimedText,
  cleanTranscriptSegments,
  TranscriptError,
} from '../src/services/ai/youtube-transcript.service';
import {
  prepareTranscriptForModel,
  parseAndValidateRoadmap,
  isRetryableStatus,
} from '../src/services/ai/youtube-ai.service';
import { youtubeRoadmapZodSchema } from '../src/services/ai/schemas/youtube.schema';
import {
  isCorruptedText,
  agentActionZodSchema,
  agentPlanZodSchema,
  deduplicateAgentActions,
} from '../src/services/ai/schemas/agent.schema';
import { validateAndNormalizeAgentPlan } from '../src/services/ai/agent.service';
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

describe('Transcript cleaning, XML parsing, language selection, and HTTP failure classification', () => {
  it('decodes single and double HTML/XML entities, strips timestamps/non-speech, and deduplicates rolling segments', () => {
    assert.equal(decodeHtmlEntities('We&#39;re learning C++ &amp; &quot;AI&quot;'), `We're learning C++ & "AI"`);
    const cleaned = cleanTranscriptText([
      { text: '[Music] Hello &amp; welcome' },
      { text: 'to ♪♪♪ TypeScript&#39;s type system [Applause]' },
    ]);
    assert.equal(cleaned, `Hello & welcome to TypeScript's type system`);

    const xml = `
      <transcript>
        <text start="0.0" dur="2.0">[00:00] &gt;&gt; [Music] Neural networks &amp;#39;explained&amp;#39;</text>
        <text start="2.0" dur="2.0">Neural networks &#39;explained&#39;</text>
        <text start="4.0" dur="3.0">Neural networks &#39;explained&#39; from scratch with linear algebra</text>
        <p t="7000" d="2000"><s>Gradient</s> <s>descent</s> <s>basics</s></p>
      </transcript>
    `;
    const segments = parseTimedText(xml);
    const cleanedSegments = cleanTranscriptSegments(segments);
    assert.equal(cleanedSegments, `Neural networks 'explained' from scratch with linear algebra Gradient descent basics`);
  });

  it('prefers manual English captions over auto-generated or non-English, and falls back to non-English when needed', () => {
    const tracks = [
      { languageCode: 'ar', baseUrl: 'https://yt.test/ar' },
      { languageCode: 'en', kind: 'asr', baseUrl: 'https://yt.test/en-asr' },
      { languageCode: 'en', baseUrl: 'https://yt.test/en-manual' },
      { languageCode: 'es', baseUrl: 'https://yt.test/es' },
    ];
    assert.equal(selectCaptionTrack(tracks, 'en')?.baseUrl, 'https://yt.test/en-manual');

    const nonEnglishOnly = [
      { languageCode: 'es', baseUrl: 'https://yt.test/es' },
      { languageCode: 'hi', kind: 'asr', baseUrl: 'https://yt.test/hi' },
    ];
    assert.equal(selectCaptionTrack(nonEnglishOnly, 'en')?.languageCode, 'es');
  });

  it('distinguishes HTTP 403/429, timeouts, captions disabled, empty transcripts, and unavailable videos accurately', async () => {
    // 1. HTTP 429 from YouTube must NOT be classified as video unavailable (404); must be RATE_LIMITED (503)
    await assert.rejects(
      () =>
        fetchCleanedTranscript('aircAruvnKk', {
          fetchImpl: async () => new Response('Too Many Requests', { status: 429 }),
        }),
      (err: any) => err?.statusCode === 503 && /rate-limiting/i.test(err?.message)
    );

    // 2. HTTP 403 from YouTube must map to BLOCKED (503), not 404
    await assert.rejects(
      () =>
        fetchCleanedTranscript('aircAruvnKk', {
          fetchImpl: async () => new Response('Forbidden', { status: 403 }),
        }),
      (err: any) => err?.statusCode === 503 && /blocked/i.test(err?.message)
    );

    // 3. Captions disabled on a playable video -> 422
    await assert.rejects(
      () =>
        fetchCleanedTranscript('aircAruvnKk', {
          fetchImpl: async () =>
            new Response(JSON.stringify({ playabilityStatus: { status: 'OK' }, captions: {} }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            }),
        }),
      (err: any) => err?.statusCode === 422 && /captions\/transcripts enabled/i.test(err?.message)
    );

    // 4. Genuine unavailable/deleted video -> 404
    await assert.rejects(
      () =>
        fetchCleanedTranscript('AAAAAAAAAAA', {
          fetchImpl: async () =>
            new Response(
              JSON.stringify({
                playabilityStatus: { status: 'ERROR', reason: 'This video is unavailable' },
              }),
              { status: 200, headers: { 'content-type': 'application/json' } }
            ),
        }),
      (err: any) => err?.statusCode === 404 && /unavailable/i.test(err?.message)
    );

    // 5. Empty transcript XML -> 422
    await assert.rejects(
      () =>
        fetchCleanedTranscript('aircAruvnKk', {
          fetchImpl: async (url) => {
            if (url.includes('/youtubei/v1/player')) {
              return new Response(
                JSON.stringify({
                  playabilityStatus: { status: 'OK' },
                  captions: {
                    playerCaptionsTracklistRenderer: {
                      captionTracks: [{ languageCode: 'en', baseUrl: 'https://www.youtube.com/api/timedtext?v=aircAruvnKk' }],
                    },
                  },
                }),
                { status: 200 }
              );
            }
            return new Response('<transcript></transcript>', { status: 200 });
          },
        }),
      (err: any) => err?.statusCode === 422 && /empty transcript/i.test(err?.message)
    );

    // 6. Timeout and network errors -> 504 and 503
    const timeoutErr = toTranscriptAppError(new TranscriptError('TIMEOUT', 'Timed out'));
    assert.equal(timeoutErr.statusCode, 504);
    const netErr = toTranscriptAppError(new TranscriptError('NETWORK', 'Connection reset'));
    assert.equal(netErr.statusCode, 503);

    // 7. Failover from ANDROID (HTTP 500) to IOS (HTTP 200 with non-English captions)
    let callCount = 0;
    const failoverResult = await fetchYouTubeTranscript('aircAruvnKk', {
      fetchImpl: async (url) => {
        callCount += 1;
        if (callCount === 1) {
          return new Response('Server Error', { status: 500 });
        }
        if (url.includes('/youtubei/v1/player')) {
          return new Response(
            JSON.stringify({
              playabilityStatus: { status: 'OK' },
              captions: {
                playerCaptionsTracklistRenderer: {
                  captionTracks: [{ languageCode: 'es', baseUrl: 'https://www.youtube.com/api/timedtext?v=aircAruvnKk&lang=es' }],
                },
              },
            }),
            { status: 200 }
          );
        }
        return new Response(
          '<transcript><text start="0" dur="3">Introducción completa a las redes neuronales y álgebra lineal aplicada</text></transcript>',
          { status: 200 }
        );
      },
    });
    assert.equal(failoverResult.client, 'IOS');
    assert.equal(failoverResult.language, 'es');
    assert.ok(failoverResult.text.includes('redes neuronales'));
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

describe('Agent corruption detection, 10-tool validation, reference resolution & deduplication', () => {
  it('detects corrupted adverb-loop descriptions ("nicely today safely always forever completely...") and repetitive text', () => {
    assert.equal(
      isCorruptedText('Implement authentication nicely today safely always forever completely totally smoothly quietly'),
      true,
      'Must detect adverb chain corruption'
    );
    assert.equal(
      isCorruptedText('task task task task task task task task task task task task task'),
      true,
      'Must detect repeated word corruption'
    );
    assert.equal(
      isCorruptedText('Design and implement the PostgreSQL schema for user sessions and refresh token rotation.'),
      false,
      'Must allow normal technical description'
    );
  });

  it('validates all 10 agent action types, resolves in-plan refIds, deduplicates, and rejects malformed arguments', () => {
    const workspace = {
      goals: [{ id: '507f1f77bcf86cd799439011', title: 'Existing Career Goal', category: 'career', status: 'active', priority: 'high', deadline: '', completionPercentage: 0 }],
      projects: [{ id: '507f1f77bcf86cd799439022', title: 'Existing Project', status: 'planned', goalIds: ['507f1f77bcf86cd799439011'], deadline: '' }],
      tasks: [{ id: '507f1f77bcf86cd799439033', goalId: '507f1f77bcf86cd799439011', title: 'Existing Task', status: 'planned', priority: 'medium', estimatedHours: 2, deadline: '' }],
    };

    const plan = validateAndNormalizeAgentPlan(
      {
        summary: 'Create a goal, project, tasks, updates, and dependencies.',
        actions: [
          { type: 'create_goal', refId: 'g_new', title: 'Learn Rust Systems Programming', category: 'academic', priority: 'high', reason: 'New learning goal' },
          { type: 'create_project', refId: 'p_new', title: 'Rust CLI Tool', goalId: 'g_new', reason: 'Hands-on project for goal' },
          { type: 'create_task', refId: 't_1', goalId: 'g_new', title: 'Install Rustup & Cargo', description: 'Set up toolchain and verify cargo build.', estimatedHours: 1, reason: 'First step' },
          // Duplicate of t_1 should be deduplicated automatically
          { type: 'create_task', refId: 't_1_dup', goalId: 'g_new', title: 'Install Rustup & Cargo', description: 'Set up toolchain and verify cargo build.', estimatedHours: 1, reason: 'Duplicate step' },
          { type: 'update_goal', goalId: '507f1f77bcf86cd799439011', priority: 'critical', reason: 'Raise priority' },
          { type: 'update_project', projectId: '507f1f77bcf86cd799439022', status: 'active', reason: 'Activate project' },
          { type: 'update_task', taskId: '507f1f77bcf86cd799439033', status: 'active', reason: 'Start existing task' },
          { type: 'connect_task_to_goal', taskId: 't_1', goalId: 'g_new', reason: 'Link task to new goal' },
          { type: 'connect_task_to_project', taskId: 't_1', projectId: 'p_new', reason: 'Link task to new project' },
          { type: 'create_task_dependency', sourceTaskId: 't_1', targetTaskId: '507f1f77bcf86cd799439033', relationshipType: 'depends-on', reason: 'Depends on existing task' },
        ],
      },
      workspace
    );

    assert.equal(plan.actions.length, 9, 'Duplicate action should be removed leaving 9 unique actions');

    // Also verify update_task_relationship (10th tool type)
    const relPlan = validateAndNormalizeAgentPlan(
      {
        summary: 'Update task relationship',
        actions: [
          {
            type: 'update_task_relationship',
            taskId: '507f1f77bcf86cd799439033',
            projectId: '507f1f77bcf86cd799439022',
            relationshipType: 'part-of',
            reason: 'Link task to existing project',
          },
        ],
      },
      workspace
    );
    assert.equal(relPlan.actions.length, 1);

    // Reject corrupted description
    assert.throws(
      () =>
        validateAndNormalizeAgentPlan(
          {
            summary: 'Corrupted test',
            actions: [
              {
                type: 'create_task',
                goalId: '507f1f77bcf86cd799439011',
                title: 'Bad Task',
                description: 'Do work nicely today safely always forever completely totally smoothly',
                reason: 'Valid reason',
              },
            ],
          },
          workspace
        ),
      /corrupted or repetitive text/i
    );

    // Reject nonexistent goalId reference
    assert.throws(
      () =>
        validateAndNormalizeAgentPlan(
          {
            summary: 'Invalid ref test',
            actions: [
              {
                type: 'create_task',
                goalId: 'nonexistent_goal_999',
                title: 'Orphan Task',
                reason: 'Should fail reference check',
              },
            ],
          },
          workspace
        ),
      /does not exist in workspace or plan/i
    );

    // Reject self-dependency
    assert.equal(
      agentActionZodSchema.safeParse({
        type: 'create_task_dependency',
        sourceTaskId: 'task_1',
        targetTaskId: 'task_1',
        reason: 'Self dependency',
      }).success,
      false
    );

    // Reject >10 actions
    assert.equal(
      agentPlanZodSchema.safeParse({
        summary: 'Too many actions',
        actions: Array.from({ length: 11 }, (_, i) => ({
          type: 'create_goal',
          title: `Goal ${i}`,
          reason: 'Testing limit',
        })),
      }).success,
      false
    );

    // Deduplicate helper test
    const deduped = deduplicateAgentActions([
      { type: 'create_goal', title: 'Same Goal', reason: 'First' },
      { type: 'create_goal', title: 'same goal', reason: 'Second' },
    ]);
    assert.equal(deduped.length, 1);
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
