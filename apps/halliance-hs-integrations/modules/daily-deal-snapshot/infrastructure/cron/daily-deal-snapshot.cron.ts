import cron from 'node-cron';
import { getErrorContext, integrationLogger } from '@config/logger';
import { RunDailyDealSnapshotUseCase } from '../../application/use-cases/run-daily-deal-snapshot.use-case';
import type { DailyDealSnapshotConfig } from '../../domain/daily-deal-snapshot.types';

export function startDailyDealSnapshotCron(
  useCase: RunDailyDealSnapshotUseCase,
  config: DailyDealSnapshotConfig,
): void {
  if (!config.cronEnabled) {
    return;
  }

  cron.schedule(
    config.cronExpression,
    async () => {
      try {
        integrationLogger.info({ expression: config.cronExpression, timezone: config.timezone }, 'Starting scheduled daily deal snapshot job');
        await useCase.runDailyDealSnapshotJob();
      } catch (error) {
        integrationLogger.error(getErrorContext(error), 'Scheduled daily deal snapshot job failed');
      }
    },
    {
      timezone: config.timezone,
    },
  );

  integrationLogger.info(
    { expression: config.cronExpression, timezone: config.timezone },
    'Daily deal snapshot cron started',
  );
}
