import { Request, Response, NextFunction } from 'express';
import { processBrainDump } from '../services/ai/brain-dump.service';
import { classifyEisenhower } from '../services/ai/eisenhower.service';
import { detectConflicts } from '../services/ai/conflict.service';
import { extractFromYouTube } from '../services/ai/youtube.service';
import { generateWeeklyPlan } from '../services/ai/weekly.service';
import { createAgentPlan, executeAgentPlan, rejectAgentPlan } from '../services/ai/agent.service';
import { AIAnalysis } from '../models/AIAnalysis.model';
import { Goal } from '../models/Goal.model';
import { Task } from '../models/Task.model';
import { User } from '../models/User.model';
import { Roadmap } from '../models/Roadmap.model';
import { Connection } from '../models/Connection.model';
import { ActivityLog } from '../models/ActivityLog.model';
import { AgentRun } from '../models/AgentRun.model';
import { AgentMemory } from '../models/AgentMemory.model';
import { sanitizeString } from '../utils/sanitize';

export async function brainDump(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.userId;
    const { text } = req.body;
    const result = await processBrainDump(userId, text);
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export async function approveBrainDump(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.userId;
    const { analysisId } = req.body;

    const analysis = await AIAnalysis.findOne({ _id: analysisId, userId, type: 'brain-dump' });
    if (!analysis) {
      res.status(404).json({ error: 'Analysis not found' });
      return;
    }

    if (analysis.userApproved) {
      res.status(400).json({ error: 'Analysis already approved' });
      return;
    }

    const parsed = analysis.parsedOutput as {
      objectives: Array<{
        title: string;
        description: string;
        category: string;
        priority: string;
        estimatedHours: number;
        deadline: string;
        suggestedTasks: Array<{ title: string; estimatedHours: number; order: number }>;
      }>;
    };

    const createdGoals = [];
    let offsetX = 100;

    for (const obj of parsed.objectives) {
      const goal = await Goal.create({
        userId,
        title: obj.title,
        description: obj.description,
        category: obj.category,
        priority: obj.priority,
        estimatedHours: obj.estimatedHours,
        deadline: obj.deadline || null,
        sourceType: 'brain-dump',
        sourceId: analysisId,
        canvasPosition: { x: offsetX, y: 200 },
      });

      // Create tasks for this goal
      for (const taskData of obj.suggestedTasks) {
        await Task.create({
          userId,
          goalId: goal._id,
          title: taskData.title,
          estimatedHours: taskData.estimatedHours,
          order: taskData.order,
          canvasPosition: { x: offsetX, y: 400 + taskData.order * 120 },
        });
      }

      createdGoals.push(goal);
      offsetX += 350;
    }

    analysis.userApproved = true;
    analysis.validationStatus = 'validated';
    await analysis.save();

    res.json({ message: 'Goals created', goalCount: createdGoals.length });
  } catch (error) {
    next(error);
  }
}

export async function eisenhower(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.userId;
    const [goals, user] = await Promise.all([
      Goal.find({ userId, status: { $in: ['planned', 'active'] } }),
      User.findById(userId),
    ]);

    if (goals.length === 0) {
      res.status(400).json({ error: 'No active goals to classify' });
      return;
    }

    const corrections = user?.eisenhowerCorrections || [];
    const result = await classifyEisenhower(userId, goals, corrections);
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export async function detectConflictsHandler(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.userId;
    const user = await User.findById(userId);
    const workHours = user?.preferences?.workHoursPerDay || 6;
    const conflicts = await detectConflicts(userId, workHours);
    res.json({ conflicts, count: conflicts.length });
  } catch (error) {
    next(error);
  }
}

export async function youtubeExtract(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.userId;
    const { url } = req.body;
    const result = await extractFromYouTube(userId, url);
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export async function approveYouTube(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.userId;
    const { analysisId } = req.body;

    const analysis = await AIAnalysis.findOne({ _id: analysisId, userId, type: 'youtube-extraction' });
    if (!analysis) {
      res.status(404).json({ error: 'Analysis not found' });
      return;
    }

    if (analysis.userApproved) {
      res.status(400).json({ error: 'Already approved' });
      return;
    }

    const parsed = analysis.parsedOutput as {
      videoTitle: string;
      summary?: string;
      canonicalUrl?: string;
      steps: Array<{ order: number; title: string; description: string; estimatedHours: number }>;
    };

    const canonicalUrl = parsed.canonicalUrl || analysis.inputText;

    // Prevent duplicate roadmap/node creation for the same video
    const existingRoadmap = await Roadmap.findOne({ userId, youtubeUrl: canonicalUrl }).lean();
    if (existingRoadmap) {
      res.status(409).json({ error: 'A roadmap for this YouTube video already exists on your canvas.' });
      return;
    }

    // Create a parent goal for the roadmap
    const totalHours = parsed.steps.reduce((sum, s) => sum + (s.estimatedHours || 1), 0);
    const parentGoal = await Goal.create({
      userId,
      title: sanitizeString(parsed.videoTitle).slice(0, 200),
      description: sanitizeString(parsed.summary || 'Learning roadmap extracted from YouTube').slice(0, 2000),
      category: 'academic',
      estimatedHours: Math.min(1000, Math.round(totalHours * 4) / 4),
      sourceType: 'youtube',
      sourceId: analysisId,
      canvasPosition: { x: 100, y: 100 },
    });

    const roadmapSteps = [];
    const createdTasks = [];
    for (const step of parsed.steps) {
      const task = await Task.create({
        userId,
        goalId: parentGoal._id,
        title: sanitizeString(step.title).slice(0, 200),
        description: sanitizeString(step.description || '').slice(0, 2000),
        estimatedHours: Math.max(0, Math.min(step.estimatedHours || 1, 1000)),
        order: step.order,
        canvasPosition: { x: 100 + (step.order - 1) * 260, y: 340 },
      });
      createdTasks.push(task);
      roadmapSteps.push({ ...step, nodeId: task._id });
    }

    // Create sequential dependency edges between roadmap steps on the canvas
    for (let i = 0; i < createdTasks.length - 1; i += 1) {
      await Connection.create({
        userId,
        sourceId: createdTasks[i]._id,
        sourceType: 'task',
        targetId: createdTasks[i + 1]._id,
        targetType: 'task',
        relationshipType: 'depends-on',
        label: 'next step',
      });
    }

    await Roadmap.create({
      userId,
      youtubeUrl: canonicalUrl,
      videoTitle: sanitizeString(parsed.videoTitle).slice(0, 300),
      steps: roadmapSteps,
      aiAnalysisId: analysis._id,
    });

    await ActivityLog.create({
      userId,
      action: 'created',
      entityType: 'goal',
      entityId: parentGoal._id,
      metadata: { title: parentGoal.title, source: 'youtube', taskCount: createdTasks.length },
    });

    analysis.userApproved = true;
    analysis.validationStatus = 'validated';
    await analysis.save();

    res.json({ message: 'Roadmap created', goalId: parentGoal._id, taskCount: createdTasks.length });
  } catch (error) {
    next(error);
  }
}

export async function weeklyPlan(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.userId;
    const user = await User.findById(userId);
    const workHours = user?.preferences?.workHoursPerDay || 6;
    const result = await generateWeeklyPlan(userId, workHours);
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export async function agentPlan(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await createAgentPlan(req.user!.userId, req.body.instruction);
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export async function executeAgent(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await executeAgentPlan(req.user!.userId, req.body.analysisId);
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export async function rejectAgent(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await rejectAgentPlan(req.user!.userId, req.body.analysisId);
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export async function listAgentRuns(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const runs = await AgentRun.find({ userId: req.user!.userId }).sort({ createdAt: -1 }).limit(25).lean();
    res.json({ runs });
  } catch (error) {
    next(error);
  }
}

export async function listAgentMemory(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const memories = await AgentMemory.find({ userId: req.user!.userId }).sort({ updatedAt: -1 }).limit(50).lean();
    res.json({ memories });
  } catch (error) {
    next(error);
  }
}
