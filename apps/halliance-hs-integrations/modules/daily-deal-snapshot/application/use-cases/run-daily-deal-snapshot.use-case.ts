import { getErrorContext, integrationLogger } from '@config/logger';
import type { HubSpotGenericObjectProperties, HubSpotPipelinesResponse } from '@halliance/api-clients';
import type {
  DailyDealSnapshotConfig,
  DailyDealSnapshotRunOptions,
  DailyDealSnapshotSummary,
  DailySnapshotDealRecord,
  MissedCommunicationInfo,
  OverdueTaskInfo,
} from '../../domain/daily-deal-snapshot.types';
import {
  parseHubSpotDatetime,
  resolveDailySnapshotWindow,
  resolveSnapshotDate,
} from '../../shared/daily-deal-snapshot.date';
import { DailyDealSnapshotHubSpotApi } from '../../infrastructure/hubspot/daily-deal-snapshot-hubspot.api';

type PipelineLabels = {
  pipelineById: Map<string, string>;
  stageById: Map<string, string>;
};

const LAST_TOUCH_TYPE_BY_COORDINATE_PREFIX: Record<string, string> = {
  '0-18': 'Communication',
  '0-27': 'Task',
  '0-46': 'Note',
  '0-48': 'Call',
  '0-49': 'Email',
};
const DESIGN_STATUS_READY_TO_SEND = 'ready to send';
const LEGACY_SNAPSHOT_DATE_FIELD = 'snapshot_date';
const LEGACY_SNAPSHOT_DATETIME_FIELD = 'snapshot_datetime';

export class RunDailyDealSnapshotUseCase {
  constructor(
    private readonly hubspotClient: DailyDealSnapshotHubSpotApi,
    private readonly config: DailyDealSnapshotConfig,
  ) {}

  async execute(options: DailyDealSnapshotRunOptions = {}): Promise<DailyDealSnapshotSummary> {
    const snapshotDate = resolveSnapshotDate(this.config.timezone);
    const window = resolveDailySnapshotWindow(
      snapshotDate,
      this.config.timezone,
      this.config.workShiftStartHour,
      this.config.workShiftEndHour,
    );

    integrationLogger.info(
      {
        snapshotDate: window.snapshotDate,
        workShiftStart: window.workShiftStart.toISOString(),
        workShiftEnd: window.workShiftEnd.toISOString(),
        dryRun: options.dryRun === true,
        limit: options.limit ?? null,
      },
      'Starting daily deal snapshot job',
    );

    const [deals, ownersMap, pipelineLabels] = await this.loadExecutionContext(options.limit);
    const summary: DailyDealSnapshotSummary = {
      snapshotDate: window.snapshotDate,
      dealsFetched: deals.length,
      snapshotsCreated: 0,
      snapshotsUpdated: 0,
      skippedNoIssues: 0,
      errors: 0,
    };

    for (const deal of deals) {
      try {
        const snapshotName = `${deal.id}_${window.snapshotDate}`;
        const lastActivityDate = parseHubSpotDatetime(deal.properties.notes_last_updated);
        const lastActivityIso = lastActivityDate?.toISOString() ?? null;
        const hoursSinceLastActivity = lastActivityDate
          ? Math.max(0, Math.floor((window.workShiftEnd.getTime() - lastActivityDate.getTime()) / 3_600_000))
          : null;
        const dealStageId = this.normalize(deal.properties.dealstage);
        const dealStageLabel = pipelineLabels.stageById.get(dealStageId) || dealStageId || null;
        const isOverdueNoActivity48h =
          !lastActivityDate || (window.workShiftEnd.getTime() - lastActivityDate.getTime()) >= 172_800_000;
        const missedCommunication = await this.getHasMissedCommunication(deal, window.workShiftStart, window.workShiftEnd);
        const overdueTaskInfo = await this.getOverdueTaskInfo(deal.id, window.workShiftEnd);
        const designNotSent = this.getDesignNotSent(deal);

        if (
          !isOverdueNoActivity48h &&
          !missedCommunication.hasMissedCommunication &&
          !overdueTaskInfo.hasOverdueTask &&
          !designNotSent
        ) {
          summary.skippedNoIssues += 1;
          continue;
        }

        const ownerId = this.normalize(deal.properties.hubspot_owner_id);
        const snapshotProperties = this.buildSnapshotProperties({
          snapshotName,
          ownerName: ownersMap.get(ownerId) || ownerId,
          ownerId,
          deal,
          pipelineLabels,
          dealStageLabel,
          lastActivityIso,
          hoursSinceLastActivity,
          isOverdueNoActivity48h,
          missedCommunication,
          designNotSent,
          overdueTaskInfo,
        });

        if (options.dryRun === true) {
          const existingSnapshot = await this.hubspotClient.findSnapshotByName(snapshotName);
          if (existingSnapshot) {
            summary.snapshotsUpdated += 1;
          } else {
            summary.snapshotsCreated += 1;
          }

          continue;
        }

        const result = await this.hubspotClient.createOrUpdateDailySnapshot(snapshotName, snapshotProperties);
        await this.hubspotClient.associateSnapshotToDeal(result.snapshot.id, deal.id);

        if (result.mode === 'created') {
          summary.snapshotsCreated += 1;
        } else {
          summary.snapshotsUpdated += 1;
        }
      } catch (error) {
        summary.errors += 1;
        integrationLogger.error(
          {
            ...getErrorContext(error),
            dealId: deal.id,
            snapshotDate: window.snapshotDate,
          },
          'Daily deal snapshot failed for one deal',
        );
      }
    }

    integrationLogger.info(summary, 'Daily deal snapshot job finished');
    return summary;
  }

  async runDailyDealSnapshotJob(options: DailyDealSnapshotRunOptions = {}): Promise<void> {
    await this.execute(options);
  }

  private async loadExecutionContext(limit?: number): Promise<
    [DailySnapshotDealRecord[], Map<string, string>, PipelineLabels]
  > {
    const deals = await this.hubspotClient.searchOpenSalesDealsForSnapshot(limit);
    const ownerIds = deals
      .map((deal) => this.normalize(deal.properties.hubspot_owner_id))
      .filter(Boolean);

    const [ownersMap, pipelineLabels] = await Promise.all([
      this.hubspotClient.loadOwnersMap(ownerIds),
      this.loadPipelineLabels(),
    ]);

    return [deals, ownersMap, pipelineLabels];
  }

  private async loadPipelineLabels(): Promise<PipelineLabels> {
    const pipelineById = new Map<string, string>();
    const stageById = new Map<string, string>();
    const result = await this.hubspotClient.getDealPipelines();

    if (!result.ok) {
      throw new Error(`Failed to load HubSpot deal pipelines: ${result.error}`);
    }

    const pipelines = Array.isArray(result.data)
      ? result.data
      : result.data.results ?? [];

    for (const pipeline of pipelines) {
      const pipelineId = this.normalize(pipeline.pipelineId ?? pipeline.id ?? null);
      const pipelineLabel = this.normalize(pipeline.label ?? null);

      if (pipelineId && pipelineLabel) {
        pipelineById.set(pipelineId, pipelineLabel);
      }

      for (const stage of pipeline.stages ?? []) {
        const stageId = this.normalize(stage.stageId ?? stage.id ?? null);
        const stageLabel = this.normalize(stage.label ?? null);

        if (stageId && stageLabel) {
          stageById.set(stageId, stageLabel);
        }
      }
    }

    return {
      pipelineById,
      stageById,
    };
  }

  private buildSnapshotProperties(input: {
    snapshotName: string;
    ownerName: string;
    ownerId: string;
    deal: DailySnapshotDealRecord;
    pipelineLabels: PipelineLabels;
    dealStageLabel: string | null;
    lastActivityIso: string | null;
    hoursSinceLastActivity: number | null;
    isOverdueNoActivity48h: boolean;
    missedCommunication: MissedCommunicationInfo;
    designNotSent: boolean;
    overdueTaskInfo: OverdueTaskInfo;
  }): HubSpotGenericObjectProperties {
    const { fieldNames } = this.config;
    const pipelineId = this.normalize(input.deal.properties.pipeline);
    const lastTouchType = this.resolveLastTouchType(input.deal.properties.hs_notes_last_activity);

    return {
      [fieldNames.snapshotName]: input.snapshotName,
      [LEGACY_SNAPSHOT_DATE_FIELD]: null,
      [LEGACY_SNAPSHOT_DATETIME_FIELD]: null,
      [fieldNames.dealOwner]: input.ownerName || null,
      [fieldNames.dealStage]: input.dealStageLabel,
      [fieldNames.dealId]: input.deal.id,
      [fieldNames.dealName]: this.normalize(input.deal.properties.dealname) || input.deal.id,
      [fieldNames.dealOwnerId]: input.ownerId || null,
      [fieldNames.pipeline]: input.pipelineLabels.pipelineById.get(pipelineId) || pipelineId || null,
      [fieldNames.lastActivityDate]: input.lastActivityIso,
      [fieldNames.hoursSinceLastActivity]:
        input.hoursSinceLastActivity == null ? null : `${input.hoursSinceLastActivity}`,
      [fieldNames.isOverdueNoActivity48h]: input.isOverdueNoActivity48h ? 'true' : 'false',
      [fieldNames.lastTouchType]: lastTouchType,
      [fieldNames.hasMissedCommunication]: input.missedCommunication.hasMissedCommunication ? 'true' : 'false',
      [fieldNames.missedCommunicationType]: input.missedCommunication.missedCommunicationType,
      [fieldNames.lastMissedCommunicationDatetime]: input.missedCommunication.lastMissedCommunicationDatetime,
      [fieldNames.designNotSent]: input.designNotSent ? 'true' : 'false',
      [fieldNames.hasOverdueTask]: input.overdueTaskInfo.hasOverdueTask ? 'true' : 'false',
      [fieldNames.overdueTaskCount]: `${input.overdueTaskInfo.overdueTaskCount}`,
      [fieldNames.nextTaskDueDate]: input.overdueTaskInfo.nextTaskDueDate,
    };
  }

  private async getHasMissedCommunication(
    deal: DailySnapshotDealRecord,
    _workShiftStart: Date,
    _workShiftEnd: Date,
  ): Promise<MissedCommunicationInfo> {
    const missedCallCount = this.parseCount(deal.properties.missed_call_unresolved);
    const unreadSmsCount = this.parseCount(deal.properties.unread_sms_unresolved);
    const hasMissedCall = missedCallCount > 0;
    const hasUnreadSms = unreadSmsCount > 0;
    const hasMissedCommunication = hasMissedCall || hasUnreadSms;

    return {
      hasMissedCommunication,
      missedCommunicationType: this.resolveMissedCommunicationType(hasMissedCall, hasUnreadSms),
      lastMissedCommunicationDatetime: hasMissedCommunication
        ? parseHubSpotDatetime(deal.properties.notes_last_updated)?.toISOString() ?? null
        : null,
    };
  }

  private async getOverdueTaskInfo(_dealId: string, _workShiftEnd: Date): Promise<OverdueTaskInfo> {
    return {
      hasOverdueTask: false,
      overdueTaskCount: 0,
      nextTaskDueDate: null,
    };
  }

  private normalize(value: string | null | undefined): string {
    return typeof value === 'string' ? value.trim() : '';
  }

  private parseCount(value: string | null | undefined): number {
    const normalized = this.normalize(value);
    if (!normalized) {
      return 0;
    }

    const parsed = Number.parseInt(normalized, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }

  private getDesignNotSent(deal: DailySnapshotDealRecord): boolean {
    return this.normalize(deal.properties.design_status).toLowerCase() === DESIGN_STATUS_READY_TO_SEND;
  }

  private resolveLastTouchType(lastActivityCoordinates: string | null | undefined): string | null {
    const normalized = this.normalize(lastActivityCoordinates);

    if (!normalized) {
      return null;
    }

    const parts = normalized.split('-');
    if (parts.length < 3) {
      return null;
    }

    const prefix = `${parts[0]}-${parts[1]}`;
    return LAST_TOUCH_TYPE_BY_COORDINATE_PREFIX[prefix] ?? null;
  }

  private resolveMissedCommunicationType(hasMissedCall: boolean, hasUnreadSms: boolean): string | null {
    if (hasMissedCall && hasUnreadSms) {
      return 'Call, SMS';
    }

    if (hasMissedCall) {
      return 'Call';
    }

    if (hasUnreadSms) {
      return 'SMS';
    }

    return null;
  }
}
