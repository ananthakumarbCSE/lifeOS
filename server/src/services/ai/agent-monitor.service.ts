import { User } from '../../models/User.model';
import { Task } from '../../models/Task.model';
import { AgentRun } from '../../models/AgentRun.model';
import { createAgentPlan } from './agent.service';
import { getEnv } from '../../config/environment';
import { logger } from '../../utils/logger';

let monitorTimer: NodeJS.Timeout | null = null;
let monitorRunning = false;

export function startAgentMonitor(): () => void {
  const { AGENT_MONITOR_INTERVAL_MS } = getEnv();
  if (AGENT_MONITOR_INTERVAL_MS <= 0) {
    logger.info('Agent monitor disabled; set AGENT_MONITOR_INTERVAL_MS to enable it.');
    return () => undefined;
  }

  monitorTimer = setInterval(() => {
    void runAgentMonitor();
  }, Math.max(60_000, AGENT_MONITOR_INTERVAL_MS));
  monitorTimer.unref();
  logger.info(`Agent monitor enabled with ${Math.max(60_000, AGENT_MONITOR_INTERVAL_MS)}ms interval.`);
  return stopAgentMonitor;
}

export function stopAgentMonitor(): void {
  if (monitorTimer) clearInterval(monitorTimer);
  monitorTimer = null;
}

export async function runAgentMonitor(): Promise<void> {
  if (monitorRunning) return;
  monitorRunning = true;

  try {
    const { AGENT_MONITOR_LOOKAHEAD_HOURS } = getEnv();
    const deadlineLimit = new Date(Date.now() + AGENT_MONITOR_LOOKAHEAD_HOURS * 60 * 60 * 1000);
    const users = await User.find({ 'preferences.agentMonitoringEnabled': true }).select('_id').lean();

    for (const user of users) {
      const [dueTask, recentRun] = await Promise.all([
        Task.findOne({ userId: user._id, status: { $ne: 'completed' }, deadline: { $ne: null, $lte: deadlineLimit } }).lean(),
        AgentRun.findOne({ userId: user._id, trigger: 'monitor', createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } }).lean(),
      ]);
      if (!dueTask || recentRun) continue;

      try {
        await createAgentPlan(
          user._id.toString(),
          'Review my overdue and soon-due tasks. Propose only the smallest safe task updates that would help me recover, and explain the urgency for each action.',
          'monitor'
        );
        logger.info(`Created monitored agent plan for user ${user._id.toString()}`);
      } catch (error) {
        logger.error(`Agent monitor failed for user ${user._id.toString()}:`, error);
      }
    }
  } catch (error) {
    logger.error('Agent monitor cycle failed:', error);
  } finally {
    monitorRunning = false;
  }
}