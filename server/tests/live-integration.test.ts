import 'dotenv/config';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import { loadEnvironment } from '../src/config/environment';
import { connectDatabase } from '../src/config/database';
import { createApp } from '../src/create-app';
import { User } from '../src/models/User.model';
import { Goal } from '../src/models/Goal.model';
import { Task } from '../src/models/Task.model';
import { Project } from '../src/models/Project.model';
import { Event } from '../src/models/Event.model';
import { Connection } from '../src/models/Connection.model';
import { Conflict } from '../src/models/Conflict.model';
import { Roadmap } from '../src/models/Roadmap.model';
import { AIAnalysis } from '../src/models/AIAnalysis.model';
import { ActivityLog } from '../src/models/ActivityLog.model';
import { RefreshToken } from '../src/models/RefreshToken.model';
import { AgentRun } from '../src/models/AgentRun.model';
import { AgentMemory } from '../src/models/AgentMemory.model';
import { runAgentMonitor } from '../src/services/ai/agent-monitor.service';

let server: http.Server;
let baseUrl = '';
const runTag = Date.now();
const userAEmail = `qa-a-${runTag}@lifeos.test`;
const userBEmail = `qa-b-${runTag}@lifeos.test`;
const password = 'TestPassword123!';

let userAId = '';
let userBId = '';
let userAToken = '';
let userBToken = '';
let userACookie = '';

async function api(
  path: string,
  options: { method?: string; body?: unknown; token?: string; cookie?: string } = {}
): Promise<{ status: number; data: any; setCookie: string | null }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.cookie) headers.Cookie = options.cookie;

  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(90000),
  });

  const text = await res.text();
  let data: any = text;
  try {
    data = JSON.parse(text);
  } catch {
    // keep text
  }

  const rawSetCookie = res.headers.get('set-cookie');
  const cookiePair = rawSetCookie ? rawSetCookie.split(';')[0] : null;
  return { status: res.status, data, setCookie: cookiePair };
}

before(async () => {
  loadEnvironment();
  await connectDatabase();
  const app = createApp();
  server = app.listen(0);
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Failed to bind ephemeral port');
  baseUrl = `http://127.0.0.1:${addr.port}/api`;
});

after(async () => {
  // Clean up all test user records from MongoDB
  const ids = [userAId, userBId].filter(Boolean);
  if (ids.length > 0) {
    await Promise.all([
      User.deleteMany({ _id: { $in: ids } }),
      Goal.deleteMany({ userId: { $in: ids } }),
      Task.deleteMany({ userId: { $in: ids } }),
      Project.deleteMany({ userId: { $in: ids } }),
      Event.deleteMany({ userId: { $in: ids } }),
      Connection.deleteMany({ userId: { $in: ids } }),
      Conflict.deleteMany({ userId: { $in: ids } }),
      Roadmap.deleteMany({ userId: { $in: ids } }),
      AIAnalysis.deleteMany({ userId: { $in: ids } }),
      ActivityLog.deleteMany({ userId: { $in: ids } }),
      RefreshToken.deleteMany({ userId: { $in: ids } }),
      AgentRun.deleteMany({ userId: { $in: ids } }),
      AgentMemory.deleteMany({ userId: { $in: ids } }),
    ]);
  }
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await mongoose.disconnect();
});

describe('1. Health, Auth, Refresh Rotation, Reuse Detection & Isolation', () => {
  it('responds 200 on /health and 401 on protected routes without token', async () => {
    const health = await api('/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.status, 'ok');

    const unauth = await api('/goals');
    assert.equal(unauth.status, 401);

    const notFound = await api('/non-existent-endpoint');
    assert.equal(notFound.status, 404);
  });

  it('registers two users, rejects invalid credentials, rotates refresh tokens, and detects reuse', async () => {
    const regA = await api('/auth/register', {
      method: 'POST',
      body: { email: userAEmail, password, displayName: 'QA User A' },
    });
    assert.equal(regA.status, 201);
    assert.ok(regA.data.accessToken);
    assert.ok(regA.setCookie?.startsWith('refreshToken='));
    userAId = regA.data.user._id;
    userAToken = regA.data.accessToken;
    const firstCookie = regA.setCookie!;

    const regB = await api('/auth/register', {
      method: 'POST',
      body: { email: userBEmail, password, displayName: 'QA User B' },
    });
    assert.equal(regB.status, 201);
    userBId = regB.data.user._id;
    userBToken = regB.data.accessToken;

    // Wrong password rejected
    const badLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: userAEmail, password: 'WrongPassword!' },
    });
    assert.equal(badLogin.status, 401);

    // Refresh token rotation
    const refreshed = await api('/auth/refresh', { method: 'POST', cookie: firstCookie });
    assert.equal(refreshed.status, 200);
    assert.ok(refreshed.data.accessToken);
    assert.ok(refreshed.setCookie && refreshed.setCookie !== firstCookie);
    const secondCookie = refreshed.setCookie!;

    // Reuse detection: replaying old firstCookie must fail 401 AND revoke family (so secondCookie also fails!)
    const reuse = await api('/auth/refresh', { method: 'POST', cookie: firstCookie });
    assert.equal(reuse.status, 401);

    const afterRevoke = await api('/auth/refresh', { method: 'POST', cookie: secondCookie });
    assert.equal(afterRevoke.status, 401);

    // Fresh login + /me + logout
    const loginA = await api('/auth/login', {
      method: 'POST',
      body: { email: userAEmail, password },
    });
    assert.equal(loginA.status, 200);
    userAToken = loginA.data.accessToken;
    userACookie = loginA.setCookie!;

    const me = await api('/auth/me', { token: userAToken });
    assert.equal(me.status, 200);
    assert.equal(me.data.user.email, userAEmail);
  });
});

describe('2. CRUD, Visual Canvas, Connections, Progress & Cross-User Isolation', () => {
  let goalId = '';
  let taskId = '';
  let connId = '';

  it('creates goal, task, project, event, connection and enforces user isolation', async () => {
    const g = await api('/goals', {
      method: 'POST',
      token: userAToken,
      body: {
        title: 'Master Distributed Systems',
        description: 'Core architecture study',
        category: 'career',
        priority: 'high',
        estimatedHours: 25,
        deadline: new Date(Date.now() + 24 * 3600_000).toISOString(),
      },
    });
    assert.equal(g.status, 201);
    goalId = g.data.goal._id;

    // Cross-user isolation: User B cannot read or delete User A's goal
    const isoGet = await api(`/goals/${goalId}`, { token: userBToken });
    assert.equal(isoGet.status, 404);
    const isoDel = await api(`/goals/${goalId}`, { method: 'DELETE', token: userBToken });
    assert.equal(isoDel.status, 404);

    const t = await api('/tasks', {
      method: 'POST',
      token: userAToken,
      body: {
        goalId,
        title: 'Read Raft Consensus Paper',
        priority: 'high',
        estimatedHours: 3,
        deadline: new Date(Date.now() + 12 * 3600_000).toISOString(),
      },
    });
    assert.equal(t.status, 201);
    taskId = t.data.task._id;

    const p = await api('/projects', {
      method: 'POST',
      token: userAToken,
      body: { title: 'Mini KV Store', goalIds: [goalId] },
    });
    assert.equal(p.status, 201);

    const now = Date.now();
    const e1 = await api('/events', {
      method: 'POST',
      token: userAToken,
      body: {
        title: 'Architecture Review',
        startDate: new Date(now + 3600_000).toISOString(),
        endDate: new Date(now + 7200_000).toISOString(),
        linkedGoalIds: [goalId],
      },
    });
    assert.equal(e1.status, 201);

    const e2 = await api('/events', {
      method: 'POST',
      token: userAToken,
      body: {
        title: 'Overlapping Standup',
        startDate: new Date(now + 5400_000).toISOString(),
        endDate: new Date(now + 9000_000).toISOString(),
      },
    });
    assert.equal(e2.status, 201);

    const c = await api('/canvas/connections', {
      method: 'POST',
      token: userAToken,
      body: {
        sourceId: taskId,
        sourceType: 'task',
        targetId: goalId,
        targetType: 'goal',
        relationshipType: 'depends-on',
        label: 'blocks goal',
      },
    });
    assert.equal(c.status, 201);
    connId = c.data.connection._id;

    // Update position and verify canvas persistence
    const pos = await api('/canvas/positions', {
      method: 'PATCH',
      token: userAToken,
      body: { updates: [{ nodeId: goalId, type: 'goal', position: { x: 420, y: 240 } }] },
    });
    assert.equal(pos.status, 200);

    const canvas = await api('/canvas', { token: userAToken });
    assert.equal(canvas.status, 200);
    const goalNode = canvas.data.nodes.find((n: any) => n.id === `goal-${goalId}`);
    assert.ok(goalNode);
    assert.deepEqual(goalNode.position, { x: 420, y: 240 });
    assert.ok(canvas.data.edges.some((e: any) => e.id === `edge-${connId}`));

    const progress = await api('/progress', { token: userAToken });
    assert.equal(progress.status, 200);
    assert.ok(progress.data.goals.total >= 1);
    assert.ok(progress.data.tasks.total >= 1);
  });
});

describe('3. AI Brain Dump, Conflict Detection & Weekly Planning (Live AI)', () => {
  it('runs Brain Dump extraction and approval workflow', async () => {
    const dump = await api('/ai/brain-dump', {
      method: 'POST',
      token: userAToken,
      body: {
        text: 'I need to prepare for my backend systems interview in 3 weeks by studying SQL indexing and caching, and finish my cloud deployment guide.',
      },
    });
    assert.equal(dump.status, 200);
    assert.ok(dump.data.analysisId);
    assert.ok(Array.isArray(dump.data.objectives) && dump.data.objectives.length >= 1);

    const approve = await api('/ai/brain-dump/approve', {
      method: 'POST',
      token: userAToken,
      body: { analysisId: dump.data.analysisId },
    });
    assert.equal(approve.status, 200);
    assert.ok(approve.data.goalCount >= 1);

    // Duplicate approve rejected
    const dupApprove = await api('/ai/brain-dump/approve', {
      method: 'POST',
      token: userAToken,
      body: { analysisId: dump.data.analysisId },
    });
    assert.equal(dupApprove.status, 400);
  });

  it('detects deterministic + AI conflicts and generates weekly plan within work hours', async () => {
    // Add second heavy goal with deadline <48h from first
    await api('/goals', {
      method: 'POST',
      token: userAToken,
      body: {
        title: 'Launch Production API',
        category: 'career',
        priority: 'critical',
        estimatedHours: 25,
        deadline: new Date(Date.now() + 36 * 3600_000).toISOString(),
      },
    });

    const conflicts = await api('/ai/conflicts/detect', { method: 'POST', token: userAToken });
    assert.equal(conflicts.status, 200);
    assert.ok(conflicts.data.count >= 2, `Expected >=2 conflicts, got ${conflicts.data.count}`);

    const weekly = await api('/ai/weekly/generate', { method: 'POST', token: userAToken });
    assert.equal(weekly.status, 200);
    assert.ok(Array.isArray(weekly.data.days) && weekly.data.days.length >= 1);
    for (const day of weekly.data.days) {
      assert.ok(day.totalHours <= 6, `Day ${day.dayName} exceeded 6h limit: ${day.totalHours}`);
    }
  });
});

describe('4. YouTube Action Extractor (Live Upgraded Free AI Model)', () => {
  it('rejects invalid URL (400) and private/unavailable video (404)', async () => {
    const invalid = await api('/ai/youtube/extract', {
      method: 'POST',
      token: userAToken,
      body: { url: 'https://example.com/not-youtube' },
    });
    assert.equal(invalid.status, 400);

    const unavailable = await api('/ai/youtube/extract', {
      method: 'POST',
      token: userAToken,
      body: { url: 'https://www.youtube.com/watch?v=AAAAAAAAAAA' },
    });
    assert.equal(unavailable.status, 404);
  });

  it('extracts roadmap from short educational video (English transcript), approves to canvas, and blocks duplicates', async () => {
    const extract = await api('/ai/youtube/extract', {
      method: 'POST',
      token: userAToken,
      body: { url: 'https://www.youtube.com/watch?v=aircAruvnKk' },
    });
    assert.equal(extract.status, 200, `Unexpected status ${extract.status}: ${JSON.stringify(extract.data)}`);
    assert.equal(extract.data.videoId, 'aircAruvnKk');
    assert.ok(extract.data.videoTitle.length > 0);
    assert.ok(extract.data.steps.length >= 2);
    console.log(
      `  [YouTube Short Edu] model=${extract.data.aiProvider}:${extract.data.aiModel}, lang=${extract.data.transcriptLanguage}, steps=${extract.data.steps.length}, title="${extract.data.videoTitle}"`
    );

    const approve = await api('/ai/youtube/approve', {
      method: 'POST',
      token: userAToken,
      body: { analysisId: extract.data.analysisId },
    });
    assert.equal(approve.status, 200);
    assert.ok(approve.data.goalId);

    // Re-extracting & approving same video must be blocked as duplicate (409)
    const extract2 = await api('/ai/youtube/extract', {
      method: 'POST',
      token: userAToken,
      body: { url: 'https://youtu.be/aircAruvnKk' },
    });
    assert.equal(extract2.status, 200);

    const dupApprove = await api('/ai/youtube/approve', {
      method: 'POST',
      token: userAToken,
      body: { analysisId: extract2.data.analysisId },
    });
    assert.equal(dupApprove.status, 409);

    // Verify roadmap goal + tasks + sequential edges exist on canvas
    const canvas = await api('/canvas', { token: userAToken });
    assert.ok(canvas.data.nodes.some((n: any) => n.id === `goal-${approve.data.goalId}`));
    assert.ok(canvas.data.edges.some((e: any) => e.data?.label === 'next step'));
  });

  it('handles long programming tutorial (4+ hour video) via smart transcript sampling', async () => {
    const extract = await api('/ai/youtube/extract', {
      method: 'POST',
      token: userAToken,
      body: { url: 'https://www.youtube.com/embed/rfscVS0vtbw' },
    });
    assert.equal(extract.status, 200, `Unexpected status ${extract.status}: ${JSON.stringify(extract.data)}`);
    assert.equal(extract.data.videoId, 'rfscVS0vtbw');
    assert.ok(extract.data.steps.length >= 3);
    console.log(
      `  [YouTube Long Tutorial Embed] model=${extract.data.aiProvider}:${extract.data.aiModel}, lang=${extract.data.transcriptLanguage}, steps=${extract.data.steps.length}, title="${extract.data.videoTitle}"`
    );
  });
});

describe('5. Agentic AI — Full End-to-End Execution, Memory, Approval & Monitor', () => {
  it('plans actions, enforces approval gate, executes tools, persists memory/runs, and blocks duplicate runs', async () => {
    // Enable monitoring preference
    const pref = await api('/auth/preferences', {
      method: 'PATCH',
      token: userAToken,
      body: { agentMonitoringEnabled: true },
    });
    assert.equal(pref.status, 200);
    assert.equal(pref.data.user.preferences.agentMonitoringEnabled, true);

    const tasksBefore = await api('/tasks', { token: userAToken });
    const countBefore = tasksBefore.data.tasks.length;

    // Step A: Plan
    const plan = await api('/ai/agent/plan', {
      method: 'POST',
      token: userAToken,
      body: {
        instruction:
          'Create two concrete follow-up tasks under my "Master Distributed Systems" goal for implementing leader election and writing integration tests.',
      },
    });
    assert.equal(plan.status, 200, `Agent plan failed: ${JSON.stringify(plan.data)}`);
    assert.ok(plan.data.analysisId);
    assert.ok(plan.data.summary.length > 0);
    assert.ok(plan.data.actions.length >= 1, 'Agent should propose at least 1 action');
    console.log(`  [Agent Plan] summary="${plan.data.summary.slice(0, 90)}...", actions=${plan.data.actions.length}`);

    // Safety check: NO mutation happened before approval
    const tasksBeforeApproval = await api('/tasks', { token: userAToken });
    assert.equal(tasksBeforeApproval.data.tasks.length, countBefore);

    // Step B: Approve and execute
    const exec = await api('/ai/agent/execute', {
      method: 'POST',
      token: userAToken,
      body: { analysisId: plan.data.analysisId },
    });
    assert.equal(exec.status, 200, `Agent execute failed: ${JSON.stringify(exec.data)}`);
    assert.ok(exec.data.executed >= 1, 'Expected at least 1 executed tool action');

    // Verify DB mutation persisted
    const tasksAfter = await api('/tasks', { token: userAToken });
    assert.ok(tasksAfter.data.tasks.length >= countBefore + 1, 'New agent task should be persisted in MongoDB');

    // Duplicate execution protection
    const dupExec = await api('/ai/agent/execute', {
      method: 'POST',
      token: userAToken,
      body: { analysisId: plan.data.analysisId },
    });
    assert.equal(dupExec.status, 400);

    // Verify AgentRun & AgentMemory endpoints
    const runs = await api('/ai/agent/runs', { token: userAToken });
    assert.equal(runs.status, 200);
    assert.ok(runs.data.runs.some((r: any) => r.status === 'completed'));

    const memory = await api('/ai/agent/memory', { token: userAToken });
    assert.equal(memory.status, 200);
    assert.ok(memory.data.memories.some((m: any) => m.key === 'last-agent-plan'));
    assert.ok(memory.data.memories.some((m: any) => m.key === 'last-agent-execution'));
  });

  it('verifies update_task goal completion sync, concurrent 409 lock, invalid-ID skip, and failed-run recovery', async () => {
    const targetGoal = await Goal.findOne({ userId: userAId, title: 'Master Distributed Systems' });
    assert.ok(targetGoal, 'Expected target goal');
    const targetTask = await Task.findOne({ userId: userAId, goalId: targetGoal._id });
    assert.ok(targetTask, 'Expected target task');

    // 1. Create a staged plan with 1 invalid-ID create_task + 1 valid update_task (status -> completed)
    const stagedAnalysis = await AIAnalysis.create({
      userId: userAId,
      type: 'agent-plan',
      inputText: 'Audit test plan for update_task, invalid ID skip, and recovery',
      rawOutput: '{}',
      parsedOutput: { summary: 'Audit plan', actions: [] },
      validationStatus: 'pending',
      userApproved: false,
    });

    // 2. Verify concurrent execution protection (409 when AgentRun is already running)
    const stagedRun = await AgentRun.create({
      userId: userAId,
      analysisId: stagedAnalysis._id,
      trigger: 'manual',
      status: 'running',
      steps: [
        {
          type: 'create_task',
          payload: { type: 'create_task', goalId: 'not-a-valid-objectid', title: 'Should Skip', reason: 'Invalid ID test' },
          status: 'pending',
          result: {},
          error: null,
        },
        {
          type: 'update_task',
          payload: { type: 'update_task', taskId: targetTask._id.toString(), status: 'completed', priority: 'critical', reason: 'Mark task complete' },
          status: 'pending',
          result: {},
          error: null,
        },
      ],
    });

    const concurrent = await api('/ai/agent/execute', {
      method: 'POST',
      token: userAToken,
      body: { analysisId: stagedAnalysis._id.toString() },
    });
    assert.equal(concurrent.status, 409, 'Concurrent execution on running AgentRun must return 409');

    // 3. Simulate recovery from a failed run (failed -> running -> completed)
    stagedRun.status = 'failed';
    stagedRun.error = 'Simulated transient failure';
    await stagedRun.save();

    const recovered = await api('/ai/agent/execute', {
      method: 'POST',
      token: userAToken,
      body: { analysisId: stagedAnalysis._id.toString() },
    });
    assert.equal(recovered.status, 200, `Failed-run recovery failed: ${JSON.stringify(recovered.data)}`);
    assert.equal(recovered.data.executed, 1, 'Should execute 1 valid update_task and skip 1 invalid-ID step');

    // Verify step statuses, MongoDB task update, and parent goal completionPercentage sync
    const finalRun = await AgentRun.findById(stagedRun._id).lean();
    assert.equal(finalRun?.status, 'completed');
    assert.equal(finalRun?.steps[0].status, 'skipped');
    assert.equal(finalRun?.steps[0].result?.reason, 'Invalid goalId format');
    assert.equal(finalRun?.steps[1].status, 'completed');

    const updatedTask = await Task.findById(targetTask._id).lean();
    assert.equal(updatedTask?.status, 'completed');
    assert.equal(updatedTask?.priority, 'critical');

    const updatedGoal = await Goal.findById(targetGoal._id).lean();
    assert.ok((updatedGoal?.completionPercentage ?? 0) > 0, 'Parent goal completionPercentage should recalculate on update_task');
  });

  it('runs autonomous background monitor without mutating tasks', async () => {
    // Ensure there is an incomplete soon-due task (previous test completed the original one)
    const goal = await Goal.findOne({ userId: userAId });
    assert.ok(goal, 'Expected a goal for monitor test');
    await Task.create({
      userId: userAId,
      goalId: goal._id,
      title: 'Urgent Security Review Before Release',
      status: 'planned',
      priority: 'critical',
      estimatedHours: 2,
      deadline: new Date(Date.now() + 6 * 3600_000),
    });

    const tasksBefore = await Task.countDocuments({ userId: userAId });
    await runAgentMonitor();
    const tasksAfter = await Task.countDocuments({ userId: userAId });
    assert.equal(tasksAfter, tasksBefore, 'Monitor must not mutate tasks without user approval');

    const monitorRun = await AgentRun.findOne({ userId: userAId, trigger: 'monitor' }).lean();
    assert.ok(monitorRun, 'Monitor should create a planned AgentRun for soon-due tasks');
    assert.equal(monitorRun.status, 'planned');
  });

  it('logs out cleanly', async () => {
    const out = await api('/auth/logout', { method: 'POST', cookie: userACookie });
    assert.equal(out.status, 200);
  });
});
