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
import { isCorruptedText } from '../src/services/ai/schemas/agent.schema';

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

    const badLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: userAEmail, password: 'WrongPassword!' },
    });
    assert.equal(badLogin.status, 401);

    const refreshed = await api('/auth/refresh', { method: 'POST', cookie: firstCookie });
    assert.equal(refreshed.status, 200);
    assert.ok(refreshed.data.accessToken);
    assert.ok(refreshed.setCookie && refreshed.setCookie !== firstCookie);
    const secondCookie = refreshed.setCookie!;

    const reuse = await api('/auth/refresh', { method: 'POST', cookie: firstCookie });
    assert.equal(reuse.status, 401);

    const afterRevoke = await api('/auth/refresh', { method: 'POST', cookie: secondCookie });
    assert.equal(afterRevoke.status, 401);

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

    const dupApprove = await api('/ai/brain-dump/approve', {
      method: 'POST',
      token: userAToken,
      body: { analysisId: dump.data.analysisId },
    });
    assert.equal(dupApprove.status, 400);
  });

  it('detects deterministic + AI conflicts and generates weekly plan within work hours', async () => {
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

describe('4. YouTube Action Extractor (Live Direct Innertube + Upgraded Free AI)', () => {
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

  it('extracts roadmap from short educational video (aircAruvnKk, English transcript), approves to canvas, and blocks duplicates', async () => {
    const extract = await api('/ai/youtube/extract', {
      method: 'POST',
      token: userAToken,
      body: { url: 'https://www.youtube.com/watch?v=aircAruvnKk' },
    });
    assert.equal(extract.status, 200, `Unexpected status ${extract.status}: ${JSON.stringify(extract.data)}`);
    assert.equal(extract.data.videoId, 'aircAruvnKk');
    assert.equal(extract.data.transcriptLanguage, 'en');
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

describe('5. Agentic AI — Complete 12-Scenario E2E Validation (TEST 1 through TEST 12)', () => {
  it('TEST 1, TEST 4, TEST 8, TEST 11: live AI creates a new Goal and 1 Task under an existing Goal with non-corrupted descriptions, approval gate, and duplicate block', async () => {
    const pref = await api('/auth/preferences', {
      method: 'PATCH',
      token: userAToken,
      body: { agentMonitoringEnabled: true },
    });
    assert.equal(pref.status, 200);
    assert.equal(pref.data.user.preferences.agentMonitoringEnabled, true);

    const goalsBefore = await Goal.countDocuments({ userId: userAId });
    const tasksBefore = await Task.countDocuments({ userId: userAId });

    // Live AI Plan requesting BOTH a new Goal (TEST 4) AND 1 Task under existing "Master Distributed Systems" Goal (TEST 1)
    const plan = await api('/ai/agent/plan', {
      method: 'POST',
      token: userAToken,
      body: {
        instruction:
          'Create a new Goal titled "Master Cloud Native Security" in the career category, and create one task titled "Implement Raft Leader Election" under my existing "Master Distributed Systems" goal.',
      },
    });
    assert.equal(plan.status, 200, `Agent plan failed: ${JSON.stringify(plan.data)}`);
    assert.ok(plan.data.analysisId);
    assert.ok(plan.data.actions.length >= 2, `Expected >=2 actions, got ${plan.data.actions.length}`);
    assert.ok(
      plan.data.actions.some((a: any) => a.type === 'create_goal'),
      'TEST 4: Agent must propose create_goal for a new Goal (not convert to create_task)'
    );
    assert.ok(
      plan.data.actions.some((a: any) => a.type === 'create_task'),
      'TEST 1: Agent must propose create_task under existing goal'
    );

    for (const action of plan.data.actions) {
      assert.equal(isCorruptedText(action.title), false, `Title corrupted: ${action.title}`);
      assert.equal(isCorruptedText(action.description), false, `Description corrupted: ${action.description}`);
      assert.equal(isCorruptedText(action.reason), false, `Reason corrupted: ${action.reason}`);
    }

    // Verify no DB changes before approval
    assert.equal(await Goal.countDocuments({ userId: userAId }), goalsBefore);
    assert.equal(await Task.countDocuments({ userId: userAId }), tasksBefore);

    // TEST 8: Approve and execute
    const exec = await api('/ai/agent/execute', {
      method: 'POST',
      token: userAToken,
      body: { analysisId: plan.data.analysisId },
    });
    assert.equal(exec.status, 200, `Agent execute failed: ${JSON.stringify(exec.data)}`);
    assert.ok(exec.data.executed >= 2);

    assert.equal(await Goal.countDocuments({ userId: userAId }), goalsBefore + 1, 'TEST 4: New Goal persisted in MongoDB');
    assert.ok((await Task.countDocuments({ userId: userAId })) >= tasksBefore + 1, 'TEST 1: New Task persisted in MongoDB');

    // TEST 11: Duplicate execution blocked with 400
    const dupExec = await api('/ai/agent/execute', {
      method: 'POST',
      token: userAToken,
      body: { analysisId: plan.data.analysisId },
    });
    assert.equal(dupExec.status, 400);
  });

  it('TEST 2, TEST 5, TEST 6, TEST 10: creates 4 Tasks under a Goal, creates a Project with connected Tasks, creates Task Dependencies, and persists on Canvas reload', async () => {
    const targetGoal = await Goal.findOne({ userId: userAId, title: 'Master Distributed Systems' });
    assert.ok(targetGoal, 'Expected Master Distributed Systems goal');

    // Stage a comprehensive multi-tool plan covering TEST 2 (4 tasks), TEST 5 (create_project + connect_task_to_project), TEST 6 (create_task_dependency + connect_task_to_goal + update_task_relationship)
    const actions = [
      {
        type: 'create_project',
        refId: 'proj_raft',
        title: 'Raft Consensus Engine',
        description: 'Production-grade Raft implementation in TypeScript.',
        goalId: targetGoal._id.toString(),
        status: 'active',
        reason: 'TEST 5: Create Project block',
      },
      {
        type: 'create_task',
        refId: 't_step1',
        goalId: targetGoal._id.toString(),
        title: 'Define RPC Message Schemas',
        description: 'Specify RequestVote and AppendEntries payloads.',
        priority: 'high',
        estimatedHours: 2,
        reason: 'TEST 2 task 1 of 4',
      },
      {
        type: 'create_task',
        refId: 't_step2',
        goalId: targetGoal._id.toString(),
        title: 'Implement Persistent WAL Log',
        description: 'Write append-only storage for term and log entries.',
        priority: 'high',
        estimatedHours: 4,
        reason: 'TEST 2 task 2 of 4',
      },
      {
        type: 'create_task',
        refId: 't_step3',
        goalId: targetGoal._id.toString(),
        title: 'Build Heartbeat and Election Timer',
        description: 'Handle randomized election timeouts and leader heartbeats.',
        priority: 'medium',
        estimatedHours: 3,
        reason: 'TEST 2 task 3 of 4',
      },
      {
        type: 'create_task',
        refId: 't_step4',
        projectId: 'proj_raft',
        title: 'Run Jepsen Partition Fault Tests',
        description: 'Verify linearizability under network partitions.',
        priority: 'critical',
        estimatedHours: 5,
        reason: 'TEST 2 task 4 of 4 & TEST 5 task under Project',
      },
      {
        type: 'connect_task_to_project',
        taskId: 't_step1',
        projectId: 'proj_raft',
        reason: 'TEST 5: Connect task 1 to Raft project',
      },
      {
        type: 'create_task_dependency',
        sourceTaskId: 't_step2',
        targetTaskId: 't_step1',
        relationshipType: 'depends-on',
        reason: 'TEST 6: WAL log depends on RPC schemas',
      },
      {
        type: 'create_task_dependency',
        sourceTaskId: 't_step3',
        targetTaskId: 't_step2',
        relationshipType: 'depends-on',
        reason: 'TEST 6: Election timer depends on WAL log',
      },
      {
        type: 'update_task_relationship',
        taskId: 't_step4',
        targetTaskId: 't_step3',
        relationshipType: 'depends-on',
        reason: 'TEST 6: Fault tests depend on election timer',
      },
    ];

    const stagedAnalysis = await AIAnalysis.create({
      userId: userAId,
      type: 'agent-plan',
      inputText: 'Create Raft project, 4 tasks, project links, and dependencies',
      rawOutput: JSON.stringify({ summary: 'Multi-block plan', actions }),
      parsedOutput: { summary: 'Multi-block plan', actions },
      validationStatus: 'pending',
      userApproved: false,
    });

    await AgentRun.create({
      userId: userAId,
      analysisId: stagedAnalysis._id,
      trigger: 'manual',
      status: 'planned',
      steps: actions.map((a) => ({ type: a.type, payload: a, status: 'pending', result: {}, error: null })),
    });

    const exec = await api('/ai/agent/execute', {
      method: 'POST',
      token: userAToken,
      body: { analysisId: stagedAnalysis._id.toString() },
    });
    assert.equal(exec.status, 200, `Multi-tool execute failed: ${JSON.stringify(exec.data)}`);
    assert.equal(exec.data.executed, 9, 'All 9 actions should execute cleanly');

    // Verify Project, 4 Tasks, and Connections in MongoDB
    const createdProject = await Project.findOne({ userId: userAId, title: 'Raft Consensus Engine' }).lean();
    assert.ok(createdProject, 'TEST 5: Project created in MongoDB');

    const createdTasks = await Task.find({
      userId: userAId,
      title: {
        $in: [
          'Define RPC Message Schemas',
          'Implement Persistent WAL Log',
          'Build Heartbeat and Election Timer',
          'Run Jepsen Partition Fault Tests',
        ],
      },
    }).lean();
    assert.equal(createdTasks.length, 4, 'TEST 2: All 4 tasks created in MongoDB');

    const projConnections = await Connection.find({
      userId: userAId,
      targetId: createdProject!._id,
      targetType: 'project',
    }).lean();
    assert.ok(projConnections.length >= 2, 'TEST 5: Tasks connected to Project via Connection records');

    const taskDeps = await Connection.find({
      userId: userAId,
      sourceType: 'task',
      targetType: 'task',
      relationshipType: 'depends-on',
    }).lean();
    assert.ok(taskDeps.length >= 3, 'TEST 6: Task dependency connections persisted');

    // TEST 10: Reload Canvas and verify all nodes and edges persist
    const canvas = await api('/canvas', { token: userAToken });
    assert.equal(canvas.status, 200);
    assert.ok(canvas.data.nodes.some((n: any) => n.id === `project-${createdProject!._id}`), 'TEST 10: Project node on canvas');
    for (const t of createdTasks) {
      assert.ok(canvas.data.nodes.some((n: any) => n.id === `task-${t._id}`), `TEST 10: Task ${t.title} on canvas`);
    }
  });

  it('TEST 3, TEST 7, TEST 9, TEST 11, TEST 12: verifies rejection workflow (no DB changes), malformed/corrupted argument rejection, update_task completion sync, concurrent 409 lock, and history/memory', async () => {
    // TEST 7: Reject a proposed execution and verify NO database changes occur
    const goalsCountBeforeReject = await Goal.countDocuments({ userId: userAId });
    const rejectAnalysis = await AIAnalysis.create({
      userId: userAId,
      type: 'agent-plan',
      inputText: 'Plan to be rejected',
      rawOutput: '{}',
      parsedOutput: {
        summary: 'Should be rejected',
        actions: [{ type: 'create_goal', title: 'Goal That Must Not Exist', reason: 'Testing rejection' }],
      },
      validationStatus: 'pending',
      userApproved: false,
    });
    await AgentRun.create({
      userId: userAId,
      analysisId: rejectAnalysis._id,
      trigger: 'manual',
      status: 'planned',
      steps: [
        {
          type: 'create_goal',
          payload: { type: 'create_goal', title: 'Goal That Must Not Exist', reason: 'Testing rejection' },
          status: 'pending',
          result: {},
          error: null,
        },
      ],
    });

    const rejectRes = await api('/ai/agent/reject', {
      method: 'POST',
      token: userAToken,
      body: { analysisId: rejectAnalysis._id.toString() },
    });
    assert.equal(rejectRes.status, 200);
    assert.equal(rejectRes.data.status, 'rejected');
    assert.equal(await Goal.countDocuments({ userId: userAId }), goalsCountBeforeReject, 'TEST 7: Rejected plan must not mutate DB');

    const execAfterReject = await api('/ai/agent/execute', {
      method: 'POST',
      token: userAToken,
      body: { analysisId: rejectAnalysis._id.toString() },
    });
    assert.equal(execAfterReject.status, 400, 'TEST 7: Rejected plan cannot be executed later');

    // TEST 3, TEST 9, TEST 11, TEST 12: Malformed/corrupted step rejection + valid update_task + update_goal + update_project + concurrent 409 lock + failed-run recovery
    const targetGoal = await Goal.findOne({ userId: userAId, title: 'Master Distributed Systems' });
    const targetProject = await Project.findOne({ userId: userAId, title: 'Raft Consensus Engine' });
    const targetTask = await Task.findOne({ userId: userAId, goalId: targetGoal!._id });
    assert.ok(targetGoal && targetProject && targetTask);

    const stagedAnalysis = await AIAnalysis.create({
      userId: userAId,
      type: 'agent-plan',
      inputText: 'Audit test plan for TEST 3, TEST 9, TEST 11, TEST 12',
      rawOutput: '{}',
      parsedOutput: { summary: 'Audit plan', actions: [] },
      validationStatus: 'pending',
      userApproved: false,
    });

    const stagedRun = await AgentRun.create({
      userId: userAId,
      analysisId: stagedAnalysis._id,
      trigger: 'manual',
      status: 'running',
      steps: [
        {
          // TEST 9a: Corrupted adverb-loop description must be rejected safely by executeAgentAction
          type: 'create_task',
          payload: {
            type: 'create_task',
            goalId: targetGoal._id.toString(),
            title: 'Corrupted Task Must Not Be Created',
            description: 'Run tests nicely today safely always forever completely totally smoothly quietly',
            reason: 'Corrupted description test',
          },
          status: 'pending',
          result: {},
          error: null,
        },
        {
          // TEST 9b: Invalid nonexistent goalId
          type: 'create_task',
          payload: {
            type: 'create_task',
            goalId: 'not-a-valid-objectid',
            title: 'Invalid Goal Task',
            reason: 'Invalid ID test',
          },
          status: 'pending',
          result: {},
          error: null,
        },
        {
          // TEST 3: Valid update_task
          type: 'update_task',
          payload: {
            type: 'update_task',
            taskId: targetTask._id.toString(),
            status: 'completed',
            priority: 'critical',
            description: 'Completed Raft paper review and summarized safety invariants.',
            reason: 'TEST 3: Mark task complete',
          },
          status: 'pending',
          result: {},
          error: null,
        },
        {
          // Valid update_goal & update_project
          type: 'update_goal',
          payload: {
            type: 'update_goal',
            goalId: targetGoal._id.toString(),
            status: 'active',
            priority: 'critical',
            reason: 'Activate goal',
          },
          status: 'pending',
          result: {},
          error: null,
        },
        {
          type: 'update_project',
          payload: {
            type: 'update_project',
            projectId: targetProject._id.toString(),
            status: 'completed',
            reason: 'Mark project completed',
          },
          status: 'pending',
          result: {},
          error: null,
        },
      ],
    });

    // TEST 11: Concurrent execution on running AgentRun -> 409
    const concurrent = await api('/ai/agent/execute', {
      method: 'POST',
      token: userAToken,
      body: { analysisId: stagedAnalysis._id.toString() },
    });
    assert.equal(concurrent.status, 409, 'TEST 11: Concurrent execution on running AgentRun must return 409');

    // TEST 12: Recovery from failed run
    stagedRun.status = 'failed';
    stagedRun.error = 'Simulated transient failure';
    await stagedRun.save();

    const recovered = await api('/ai/agent/execute', {
      method: 'POST',
      token: userAToken,
      body: { analysisId: stagedAnalysis._id.toString() },
    });
    assert.equal(recovered.status, 200, `Failed-run recovery failed: ${JSON.stringify(recovered.data)}`);
    assert.equal(recovered.data.executed, 3, 'Should execute 3 valid updates and skip 2 malformed/invalid steps');

    // Verify corrupted task was NEVER created in MongoDB (TEST 9)
    const corruptedInDb = await Task.findOne({ userId: userAId, title: 'Corrupted Task Must Not Be Created' }).lean();
    assert.equal(corruptedInDb, null, 'TEST 9: Corrupted task must never be written to MongoDB');

    const finalRun = await AgentRun.findById(stagedRun._id).lean();
    assert.equal(finalRun?.status, 'completed');
    assert.equal(finalRun?.steps[0].status, 'skipped');
    assert.match(String(finalRun?.steps[0].result?.reason || ''), /corrupted or repetitive text/i);
    assert.equal(finalRun?.steps[1].status, 'skipped');
    assert.equal(finalRun?.steps[2].status, 'completed');
    assert.equal(finalRun?.steps[3].status, 'completed');
    assert.equal(finalRun?.steps[4].status, 'completed');

    // Verify TEST 3 updates persisted
    const updatedTask = await Task.findById(targetTask._id).lean();
    assert.equal(updatedTask?.status, 'completed');
    assert.equal(updatedTask?.priority, 'critical');

    const updatedGoal = await Goal.findById(targetGoal._id).lean();
    assert.ok((updatedGoal?.completionPercentage ?? 0) > 0, 'Parent goal completionPercentage recalculated');

    // TEST 12: Verify execution history & memory endpoints
    const runs = await api('/ai/agent/runs', { token: userAToken });
    assert.equal(runs.status, 200);
    assert.ok(runs.data.runs.length >= 3);

    const memory = await api('/ai/agent/memory', { token: userAToken });
    assert.equal(memory.status, 200);
    assert.ok(memory.data.memories.some((m: any) => m.key === 'last-agent-plan'));
    assert.ok(memory.data.memories.some((m: any) => m.key === 'last-agent-execution'));
    assert.ok(memory.data.memories.some((m: any) => m.key === 'last-agent-rejection'));
  });

  it('runs autonomous background monitor without mutating tasks', async () => {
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
