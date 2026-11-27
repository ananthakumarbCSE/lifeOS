
import { Router } from 'express';
import {
  brainDump,
  approveBrainDump,
  eisenhower,
  detectConflictsHandler,
  youtubeExtract,
  approveYouTube,
  weeklyPlan,
  agentPlan,
  executeAgent,
  rejectAgent,
  listAgentRuns,
  listAgentMemory,
} from '../controllers/ai.controller';
import { validate } from '../middleware/validate.middleware';
import { authMiddleware } from '../middleware/auth.middleware';
import { aiRateLimiter } from '../middleware/rate-limit.middleware';
import {
  brainDumpSchema,
  youtubeExtractSchema,
  approveAnalysisSchema,
  agentPlanSchema,
} from '../validators/ai.validator';

const router = Router();

router.use(authMiddleware);

// AI generation endpoints: protected by the AI generation limiter.
router.post('/brain-dump', aiRateLimiter, validate(brainDumpSchema), brainDump);
router.post('/eisenhower', aiRateLimiter, eisenhower);
router.post('/conflicts/detect', aiRateLimiter, detectConflictsHandler);
router.post('/youtube/extract', aiRateLimiter, validate(youtubeExtractSchema), youtubeExtract);
router.post('/weekly/generate', aiRateLimiter, weeklyPlan);
router.post('/agent/plan', aiRateLimiter, validate(agentPlanSchema), agentPlan);

// Approval and execution endpoints: authenticated and validated,
// but not charged against the AI generation request limit.
router.post('/brain-dump/approve', validate(approveAnalysisSchema), approveBrainDump);
router.post('/youtube/approve', validate(approveAnalysisSchema), approveYouTube);
router.post('/agent/execute', validate(approveAnalysisSchema), executeAgent);
router.post('/agent/reject', validate(approveAnalysisSchema), rejectAgent);

// Read-only endpoints.
router.get('/agent/runs', listAgentRuns);
router.get('/agent/memory', listAgentMemory);

export default router;
