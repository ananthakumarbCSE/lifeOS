import 'dotenv/config';
import { loadEnvironment, getEnv } from './config/environment';
import { connectDatabase } from './config/database';
import { logger } from './utils/logger';
import { startAgentMonitor } from './services/ai/agent-monitor.service';
import { createApp } from './create-app';

async function bootstrap(): Promise<void> {
  // Validate environment first
  loadEnvironment();
  const { PORT, NODE_ENV } = getEnv();

  // Connect to database
  await connectDatabase();

  const app = createApp();

  app.listen(PORT, () => {
    logger.info(`🚀 LifeOS API server running on port ${PORT} [${NODE_ENV}]`);
  });

  const stopAgentMonitor = startAgentMonitor();

  // Graceful shutdown
  const shutdown = async (signal: string) => {
    logger.info(`${signal} received. Shutting down gracefully...`);
    stopAgentMonitor();
    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

bootstrap().catch((error) => {
  logger.error('Failed to start server:', error);
  process.exit(1);
});
