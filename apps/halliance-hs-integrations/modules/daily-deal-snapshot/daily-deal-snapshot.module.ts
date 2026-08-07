import { integrationLogger } from '@config/logger';
import type { DailyDealSnapshotRunOptions } from './domain/daily-deal-snapshot.types';
import { RunDailyDealSnapshotUseCase } from './application/use-cases/run-daily-deal-snapshot.use-case';
import { startDailyDealSnapshotCron } from './infrastructure/cron/daily-deal-snapshot.cron';
import { DailyDealSnapshotHubSpotApi } from './infrastructure/hubspot/daily-deal-snapshot-hubspot.api';
import { loadDailyDealSnapshotConfig } from './shared/daily-deal-snapshot.config';

export class DailyDealSnapshotModule {
  private readonly config = loadDailyDealSnapshotConfig();
  private readonly hubspotApi = new DailyDealSnapshotHubSpotApi(
    process.env.HUBSPOT_ACCESS_TOKEN || '',
    integrationLogger,
    this.config,
  );
  private readonly useCase = new RunDailyDealSnapshotUseCase(this.hubspotApi, this.config);

  startCron(): void {
    startDailyDealSnapshotCron(this.useCase, this.config);
  }

  async run(options: DailyDealSnapshotRunOptions = {}): Promise<void> {
    await this.useCase.runDailyDealSnapshotJob(options);
  }
}
