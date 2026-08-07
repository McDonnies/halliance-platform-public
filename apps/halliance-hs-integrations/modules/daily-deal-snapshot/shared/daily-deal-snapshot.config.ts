import type { DailyDealSnapshotConfig, DailyDealSnapshotFieldNames } from '../domain/daily-deal-snapshot.types';

// Placeholders: real HubSpot team ids are account-specific, override via env.
const DEFAULT_TEAM_IDS = ['300000000', '300000001'];

// These defaults are centralized here so they can be updated in one place after
// verifying the custom object schema in HubSpot.
const DEFAULT_FIELD_NAMES: DailyDealSnapshotFieldNames = {
  snapshotName: 'snapshot_name',
  dealOwner: 'deal_owner',
  dealStage: 'deal_stage',
  dealId: 'deal_id',
  dealName: 'deal_name',
  dealOwnerId: 'deal_owner_id',
  pipeline: 'pipeline',
  lastActivityDate: 'last_activity_date',
  hoursSinceLastActivity: 'hours_since_last_activity',
  isOverdueNoActivity48h: 'is_overdue_no_activity_48h',
  lastTouchType: 'last_touch_type',
  hasMissedCommunication: 'has_missed_communication',
  missedCommunicationType: 'missed_communication_type',
  lastMissedCommunicationDatetime: 'last_missed_communication_datetime',
  designNotSent: 'design_not_sent',
  hasOverdueTask: 'has_overdue_task',
  overdueTaskCount: 'overdue_task_count',
  nextTaskDueDate: 'next_task_due_date',
};

function requiredEnv(name: string): string {
  const value = (process.env[name] ?? '').trim();
  if (!value) {
    throw new Error(`${name} is not configured`);
  }

  return value;
}

function integerEnv(name: string, fallback: number): number {
  const raw = (process.env[name] ?? '').trim();
  if (!raw) {
    return fallback;
  }

  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) {
    throw new Error(`${name} must be an integer`);
  }

  return parsed;
}

function requiredIntegerEnv(name: string): number {
  const raw = requiredEnv(name);
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) {
    throw new Error(`${name} must be an integer`);
  }

  return parsed;
}

function booleanEnv(name: string, fallback: boolean): boolean {
  const raw = (process.env[name] ?? '').trim().toLowerCase();
  if (!raw) {
    return fallback;
  }

  return raw === 'true';
}

function csvEnv(name: string, fallback: string[] = []): string[] {
  const raw = (process.env[name] ?? '').trim();
  if (!raw) {
    return fallback;
  }

  return raw
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
}

export function loadDailyDealSnapshotConfig(): DailyDealSnapshotConfig {
  return {
    objectTypeId: requiredEnv('HUBSPOT_DAILY_DEAL_SNAPSHOT_OBJECT_TYPE_ID'),
    snapshotToDealAssociationTypeId: requiredIntegerEnv('HUBSPOT_DAILY_DEAL_SNAPSHOT_TO_DEAL_ASSOCIATION_TYPE_ID'),
    snapshotToDealAssociationCategory:
      (process.env.HUBSPOT_DAILY_DEAL_SNAPSHOT_TO_DEAL_ASSOCIATION_CATEGORY ?? 'USER_DEFINED').trim() || 'USER_DEFINED',
    salesPipelineId: requiredEnv('HUBSPOT_SALES_PIPELINE_ID'),
    excludedStageIds: csvEnv('HUBSPOT_DAILY_DEAL_SNAPSHOT_EXCLUDED_STAGE_IDS'),
    timezone: (process.env.BUSINESS_TIMEZONE ?? 'America/Los_Angeles').trim() || 'America/Los_Angeles',
    workShiftStartHour: integerEnv('WORK_SHIFT_START_HOUR', 5),
    workShiftEndHour: integerEnv('WORK_SHIFT_END_HOUR', 20),
    cronEnabled: booleanEnv('SNAPSHOT_CRON_ENABLED', false),
    cronExpression: (process.env.SNAPSHOT_CRON ?? '0 20 * * *').trim() || '0 20 * * *',
    teamIds: DEFAULT_TEAM_IDS,
    fieldNames: DEFAULT_FIELD_NAMES,
  };
}
