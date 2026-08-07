import type { HubSpotGenericObjectProperties } from '@halliance/api-clients';

export type DailyDealSnapshotRunOptions = {
  dryRun?: boolean;
  limit?: number;
};

export type DailyDealSnapshotConfig = {
  objectTypeId: string;
  snapshotToDealAssociationTypeId: number;
  snapshotToDealAssociationCategory: string;
  salesPipelineId: string;
  excludedStageIds: string[];
  timezone: string;
  workShiftStartHour: number;
  workShiftEndHour: number;
  cronEnabled: boolean;
  cronExpression: string;
  teamIds: string[];
  fieldNames: DailyDealSnapshotFieldNames;
};

export type DailyDealSnapshotFieldNames = {
  snapshotName: string;
  dealOwner: string;
  dealStage: string;
  dealId: string;
  dealName: string;
  dealOwnerId: string;
  pipeline: string;
  lastActivityDate: string;
  hoursSinceLastActivity: string;
  isOverdueNoActivity48h: string;
  lastTouchType: string;
  hasMissedCommunication: string;
  missedCommunicationType: string;
  lastMissedCommunicationDatetime: string;
  designNotSent: string;
  hasOverdueTask: string;
  overdueTaskCount: string;
  nextTaskDueDate: string;
};

export type DailySnapshotDealProperties = {
  dealname?: string | null;
  hubspot_owner_id?: string | null;
  hubspot_team_id?: string | null;
  dealstage?: string | null;
  pipeline?: string | null;
  createdate?: string | null;
  notes_last_updated?: string | null;
  hs_notes_last_activity?: string | null;
  hs_is_closed?: string | null;
  missed_call_unresolved?: string | null;
  unread_sms_unresolved?: string | null;
  design_status?: string | null;
};

export type DailySnapshotDealRecord = {
  id: string;
  properties: DailySnapshotDealProperties;
};

export type DailySnapshotRecord = {
  id: string;
  properties: HubSpotGenericObjectProperties;
};

export type DailySnapshotWindow = {
  snapshotDate: string;
  workShiftStart: Date;
  workShiftEnd: Date;
};

export type MissedCommunicationInfo = {
  hasMissedCommunication: boolean;
  missedCommunicationType: string | null;
  lastMissedCommunicationDatetime: string | null;
};

export type OverdueTaskInfo = {
  hasOverdueTask: boolean;
  overdueTaskCount: number;
  nextTaskDueDate: string | null;
};

export type DailyDealSnapshotSummary = {
  snapshotDate: string;
  dealsFetched: number;
  snapshotsCreated: number;
  snapshotsUpdated: number;
  skippedNoIssues: number;
  errors: number;
};
