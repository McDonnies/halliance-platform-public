import 'dotenv/config';

type DealTagField = 'unread_sms_unresolved' | 'missed_call_unresolved';
type ActivityType = 'calls' | 'communications' | 'emails';

type HubSpotPaging = {
  next?: {
    after?: string | null;
  } | null;
};

type HubSpotSearchFilter = {
  propertyName: string;
  operator: string;
  value: string;
};

type HubSpotSearchFilterGroup = {
  filters: HubSpotSearchFilter[];
};

type HubSpotDealProperties = {
  dealname?: string | null;
  dealstage?: string | null;
  pipeline?: string | null;
  hs_is_closed?: string | null;
  hs_lastmodifieddate?: string | null;
  unread_sms_unresolved?: string | null;
  missed_call_unresolved?: string | null;
};

type HubSpotDealRecord = {
  id: string;
  properties: HubSpotDealProperties;
  createdAt?: string;
  updatedAt?: string;
};

type HubSpotDealSearchResponse = {
  total?: number;
  results: HubSpotDealRecord[];
  paging?: HubSpotPaging;
};

type HubSpotAssociationsResponse = {
  results: Array<{
    toObjectId: number;
  }>;
  paging?: HubSpotPaging;
};

type HubSpotObjectResponse<TProperties> = {
  id: string;
  properties: TProperties;
  createdAt?: string;
  updatedAt?: string;
};

type HubSpotCallProperties = {
  hs_call_title?: string | null;
  hs_call_body?: string | null;
  hs_timestamp?: string | null;
  hs_createdate?: string | null;
  hs_lastmodifieddate?: string | null;
};

type HubSpotCommunicationProperties = {
  hs_communication_body?: string | null;
  hs_communication_channel_type?: string | null;
  hs_timestamp?: string | null;
  hs_createdate?: string | null;
  hs_lastmodifieddate?: string | null;
};

type HubSpotEmailProperties = {
  hs_email_subject?: string | null;
  hs_email_text?: string | null;
  hs_email_direction?: string | null;
  hs_email_status?: string | null;
  hs_timestamp?: string | null;
  hs_createdate?: string | null;
  hs_lastmodifieddate?: string | null;
};

type DealActivity = {
  type: ActivityType;
  id: string;
  timestamp: string;
  summary: string;
};

type ProposedUpdate = {
  field: DealTagField;
  currentValue: '0' | '1';
  nextValue: '0' | '1';
  evidence: DealActivity;
};

type DealEvaluation = {
  deal: HubSpotDealRecord;
  activities: DealActivity[];
  updates: ProposedUpdate[];
};

type CliOptions = {
  dryRun: boolean;
  includeClosed: boolean;
  limit: number | null;
  activityTypes: ActivityType[];
  onlyFlagged: boolean;
};

const HUBSPOT_BASE_URL = 'https://api.hubapi.com';
const DEFAULT_ACTIVITY_TYPES: ActivityType[] = ['calls', 'communications', 'emails'];
const unavailableActivityTypes = new Set<ActivityType>();
const DEAL_PROPERTIES = [
  'dealname',
  'dealstage',
  'pipeline',
  'hs_is_closed',
  'hs_lastmodifieddate',
  'unread_sms_unresolved',
  'missed_call_unresolved',
];

function env(name: string): string {
  return (process.env[name] ?? '').trim();
}

function normalizeValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function hasFlag(flag: string): boolean {
  return process.argv.includes(flag);
}

function getNamedArgument(name: string): string {
  const index = process.argv.findIndex((arg: string) => arg === name);
  if (index < 0) {
    return '';
  }

  return process.argv[index + 1]?.trim() || '';
}

function parseLimit(value: string): number | null {
  if (!value) {
    return null;
  }

  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Invalid --limit value: ${value}`);
  }

  return parsed;
}

function parseActivityTypes(value: string): ActivityType[] {
  if (!value) {
    return [...DEFAULT_ACTIVITY_TYPES];
  }

  const parsed = Array.from(
    new Set(
      value
        .split(',')
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean),
    ),
  );

  const invalid = parsed.filter(
    (item): item is string => !DEFAULT_ACTIVITY_TYPES.includes(item as ActivityType),
  );

  if (invalid.length > 0) {
    throw new Error(`Invalid --activity-types values: ${invalid.join(', ')}`);
  }

  return parsed as ActivityType[];
}

function parseOptions(): CliOptions {
  const dryRun = !hasFlag('--apply');
  if (hasFlag('--apply') && (hasFlag('--dry') || hasFlag('--dry-run'))) {
    throw new Error('Use either --apply or --dry-run, not both.');
  }

  return {
    dryRun,
    includeClosed: hasFlag('--include-closed'),
    limit: parseLimit(getNamedArgument('--limit')),
    activityTypes: parseActivityTypes(getNamedArgument('--activity-types')),
    onlyFlagged: hasFlag('--only-flagged'),
  };
}

function printUsage(): void {
  console.log(`
Usage: npm run reconcile-deal-tags:dev -- [options]

Options:
  --dry-run                  Preview changes without writing to HubSpot (default)
  --apply                    Apply property updates in HubSpot
  --include-closed           Include closed deals in the unresolved scan
  --only-flagged             Scan only deals where SMS or Missed call is currently 1
  --limit <number>           Stop after evaluating N deals
  --activity-types <list>    Comma-separated list: calls,communications,emails
`);
}

function ensureAccessToken(): string {
  const token = env('HUBSPOT_ACCESS_TOKEN');
  if (!token) {
    throw new Error('HUBSPOT_ACCESS_TOKEN is not configured in .env');
  }

  return token;
}

function buildQuery(params: Record<string, string | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) {
      query.set(key, value);
    }
  }

  const serialized = query.toString();
  return serialized ? `?${serialized}` : '';
}

async function hubspotRequest<T>(
  accessToken: string,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers ?? {});
  headers.set('Authorization', `Bearer ${accessToken}`);
  headers.set('Accept', 'application/json');

  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${HUBSPOT_BASE_URL}${path}`, {
    ...init,
    headers,
  });

  const text = await response.text();
  const data = text ? JSON.parse(text) : {};

  if (!response.ok) {
    const message =
      typeof data?.message === 'string'
        ? data.message
        : `HubSpot request failed with status ${response.status}`;
    throw new Error(`${message} (${path})`);
  }

  return data as T;
}

async function searchCandidateDeals(
  accessToken: string,
  options: CliOptions,
): Promise<HubSpotDealRecord[]> {
  const results: HubSpotDealRecord[] = [];
  let after = '';

  do {
    const baseClosedFilter = options.includeClosed
      ? []
      : [{ propertyName: 'hs_is_closed', operator: 'EQ', value: 'false' }];
    const filterGroups: HubSpotSearchFilterGroup[] | undefined = options.onlyFlagged
      ? [
          {
            filters: [{ propertyName: 'unread_sms_unresolved', operator: 'EQ', value: '1' }, ...baseClosedFilter],
          },
          {
            filters: [{ propertyName: 'missed_call_unresolved', operator: 'EQ', value: '1' }, ...baseClosedFilter],
          },
        ]
      : baseClosedFilter.length > 0
        ? [
            {
              filters: baseClosedFilter,
            },
          ]
        : undefined;

    const payload = {
      properties: DEAL_PROPERTIES,
      limit: 100,
      ...(filterGroups ? { filterGroups } : {}),
      ...(after ? { after } : {}),
    };

    const page = await hubspotRequest<HubSpotDealSearchResponse>(accessToken, '/crm/v3/objects/deals/search', {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    results.push(...page.results);

    if (options.limit != null && results.length >= options.limit) {
      return results.slice(0, options.limit);
    }

    after = normalizeValue(page.paging?.next?.after);
  } while (after);

  return results;
}

async function listAssociationIds(
  accessToken: string,
  dealId: string,
  objectType: ActivityType,
): Promise<string[]> {
  const ids: string[] = [];
  let after = '';

  do {
    const query = buildQuery({
      limit: '500',
      ...(after ? { after } : {}),
    });

    const page = await hubspotRequest<HubSpotAssociationsResponse>(
      accessToken,
      `/crm/v4/objects/deals/${encodeURIComponent(dealId)}/associations/${objectType}${query}`,
    );

    ids.push(
      ...page.results
        .map((item) => `${item.toObjectId}`.trim())
        .filter(Boolean),
    );

    after = normalizeValue(page.paging?.next?.after);
  } while (after);

  return ids;
}

async function getObject<TProperties>(
  accessToken: string,
  objectType: ActivityType,
  objectId: string,
  properties: string[],
): Promise<HubSpotObjectResponse<TProperties>> {
  const query = buildQuery({
    properties: properties.join(','),
  });

  return hubspotRequest<HubSpotObjectResponse<TProperties>>(
    accessToken,
    `/crm/v3/objects/${objectType}/${encodeURIComponent(objectId)}${query}`,
  );
}

function resolveActivityTimestamp(
  properties: Record<string, string | null | undefined>,
  fallbacks: Array<string | undefined>,
): string {
  const directCandidates = [
    normalizeValue(properties.hs_timestamp),
    normalizeValue(properties.hs_createdate),
    normalizeValue(properties.hs_lastmodifieddate),
    ...fallbacks.map((value) => normalizeValue(value)),
  ];

  const timestamp = directCandidates.find(Boolean);
  if (!timestamp) {
    throw new Error('Activity timestamp is empty');
  }

  return timestamp;
}

function excerpt(value: string, maxLength = 120): string {
  const normalized = value.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }

  return `${normalized.slice(0, maxLength - 3)}...`;
}

function buildActivitySummary(type: ActivityType, properties: Record<string, string | null | undefined>): string {
  switch (type) {
    case 'calls':
      return excerpt(
        [
          normalizeValue(properties.hs_call_title),
          normalizeValue(properties.hs_call_body),
        ]
          .filter(Boolean)
          .join(' | ') || 'Call activity',
      );
    case 'communications':
      return excerpt(
        [
          normalizeValue(properties.hs_communication_channel_type),
          normalizeValue(properties.hs_communication_body),
        ]
          .filter(Boolean)
          .join(' | ') || 'Communication activity',
      );
    case 'emails':
      return excerpt(
        [
          normalizeValue(properties.hs_email_direction),
          normalizeValue(properties.hs_email_subject),
          normalizeValue(properties.hs_email_text),
        ]
          .filter(Boolean)
          .join(' | ') || 'Email activity',
      );
  }
}

async function collectActivitiesForType(
  accessToken: string,
  dealId: string,
  activityType: ActivityType,
): Promise<DealActivity[]> {
  const ids = await listAssociationIds(accessToken, dealId, activityType);
  const activities: DealActivity[] = [];

  for (const id of ids) {
    if (activityType === 'calls') {
      const record = await getObject<HubSpotCallProperties>(accessToken, activityType, id, [
        'hs_call_title',
        'hs_call_body',
        'hs_timestamp',
        'hs_createdate',
        'hs_lastmodifieddate',
      ]);

      activities.push({
        type: activityType,
        id: record.id,
        timestamp: resolveActivityTimestamp(record.properties, [record.createdAt, record.updatedAt]),
        summary: buildActivitySummary(activityType, record.properties),
      });
      continue;
    }

    if (activityType === 'communications') {
      const record = await getObject<HubSpotCommunicationProperties>(accessToken, activityType, id, [
        'hs_communication_body',
        'hs_communication_channel_type',
        'hs_timestamp',
        'hs_createdate',
        'hs_lastmodifieddate',
      ]);

      activities.push({
        type: activityType,
        id: record.id,
        timestamp: resolveActivityTimestamp(record.properties, [record.createdAt, record.updatedAt]),
        summary: buildActivitySummary(activityType, record.properties),
      });
      continue;
    }

    if (activityType === 'emails') {
      const record = await getObject<HubSpotEmailProperties>(accessToken, activityType, id, [
        'hs_email_subject',
        'hs_email_text',
        'hs_email_direction',
        'hs_email_status',
        'hs_timestamp',
        'hs_createdate',
        'hs_lastmodifieddate',
      ]);

      activities.push({
        type: activityType,
        id: record.id,
        timestamp: resolveActivityTimestamp(record.properties, [record.createdAt, record.updatedAt]),
        summary: buildActivitySummary(activityType, record.properties),
      });

    }

  }

  return activities;
}

async function collectActivities(
  accessToken: string,
  dealId: string,
  activityTypes: ActivityType[],
): Promise<DealActivity[]> {
  const collected: DealActivity[] = [];

  for (const activityType of activityTypes) {
    if (unavailableActivityTypes.has(activityType)) {
      continue;
    }

    try {
      const activities = await collectActivitiesForType(accessToken, dealId, activityType);
      collected.push(...activities);
    } catch (error) {
      if (error instanceof Error && /required scopes/i.test(error.message)) {
        unavailableActivityTypes.add(activityType);
        console.warn(`Skipping activity type "${activityType}" because the current HubSpot token lacks required scopes.`);
        continue;
      }

      throw error;
    }
  }

  return collected.sort((left, right) => left.timestamp.localeCompare(right.timestamp));
}

function isResolvingActivity(field: DealTagField, activity: DealActivity): boolean {
  const summary = activity.summary.toLowerCase();

  if (activity.type === 'communications') {
    if (summary.includes('sms received') || summary.includes('mms received')) {
      return false;
    }

    if (field === 'missed_call_unresolved' && summary.includes('missed call')) {
      return false;
    }
  }

  return true;
}

function isSmsTrigger(activity: DealActivity): boolean {
  const summary = activity.summary.toLowerCase();
  return activity.type === 'communications' && (summary.includes('sms received') || summary.includes('mms received'));
}

function isMissedCallTrigger(activity: DealActivity): boolean {
  const summary = activity.summary.toLowerCase();
  return activity.type === 'calls' && summary.includes('missed call');
}

function deriveExpectedFlagState(
  field: DealTagField,
  activities: DealActivity[],
): { expectedValue: '0' | '1'; evidence: DealActivity | null } {
  let expectedValue: '0' | '1' = '0';
  let evidence: DealActivity | null = null;

  for (const activity of activities) {
    if (field === 'unread_sms_unresolved') {
      if (isSmsTrigger(activity)) {
        expectedValue = '1';
        evidence = activity;
        continue;
      }

      if (isResolvingActivity(field, activity)) {
        expectedValue = '0';
        evidence = activity;
      }
      continue;
    }

    if (isMissedCallTrigger(activity)) {
      expectedValue = '1';
      evidence = activity;
      continue;
    }

    if (isResolvingActivity(field, activity)) {
      expectedValue = '0';
      evidence = activity;
    }
  }

  return { expectedValue, evidence };
}

function evaluateDeal(deal: HubSpotDealRecord, activities: DealActivity[]): DealEvaluation {
  const updates: ProposedUpdate[] = [];
  const currentSmsValue = normalizeValue(deal.properties.unread_sms_unresolved) === '1' ? '1' : '0';
  const currentMissedValue = normalizeValue(deal.properties.missed_call_unresolved) === '1' ? '1' : '0';
  const smsState = deriveExpectedFlagState('unread_sms_unresolved', activities);
  const missedState = deriveExpectedFlagState('missed_call_unresolved', activities);

  if (smsState.expectedValue !== currentSmsValue && smsState.evidence) {
    updates.push({
      field: 'unread_sms_unresolved',
      currentValue: currentSmsValue,
      nextValue: smsState.expectedValue,
      evidence: smsState.evidence,
    });
  }

  if (missedState.expectedValue !== currentMissedValue && missedState.evidence) {
    updates.push({
      field: 'missed_call_unresolved',
      currentValue: currentMissedValue,
      nextValue: missedState.expectedValue,
      evidence: missedState.evidence,
    });
  }

  return { deal, activities, updates };
}

async function updateDeal(
  accessToken: string,
  dealId: string,
  properties: Partial<Record<DealTagField, '0' | '1'>>,
): Promise<void> {
  await hubspotRequest(accessToken, `/crm/v3/objects/deals/${encodeURIComponent(dealId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ properties }),
  });
}

function printDealEvaluation(evaluation: DealEvaluation, dryRun: boolean): void {
  const { deal, updates } = evaluation;
  const label = normalizeValue(deal.properties.dealname) || '(no deal name)';
  const mode = dryRun ? 'DRY-RUN' : 'APPLY';

  console.log(`\n[${mode}] Deal ${deal.id} | ${label}`);
  console.log(
    `Current flags: SMS=${normalizeValue(deal.properties.unread_sms_unresolved) || '0'} Missed=${normalizeValue(deal.properties.missed_call_unresolved) || '0'}`,
  );

  for (const update of updates) {
    console.log(
      `  ${update.field} ${update.currentValue} -> ${update.nextValue} | evidence=${update.evidence.type}#${update.evidence.id} @ ${update.evidence.timestamp}`,
    );
    console.log(`    ${update.evidence.summary}`);
  }
}

async function main(): Promise<void> {
  if (hasFlag('--help') || hasFlag('-h')) {
    printUsage();
    return;
  }

  const options = parseOptions();
  const accessToken = ensureAccessToken();

  console.log(
    JSON.stringify(
      {
        mode: options.dryRun ? 'dry-run' : 'apply',
        includeClosed: options.includeClosed,
        onlyFlagged: options.onlyFlagged,
        limit: options.limit,
        activityTypes: options.activityTypes,
      },
      null,
      2,
    ),
  );

  const dealCandidates = await searchCandidateDeals(accessToken, options);
  console.log(`Loaded candidate deals: ${dealCandidates.length}`);

  let processedDeals = 0;
  let dealsWithUpdates = 0;
  let appliedDeals = 0;
  let failedDeals = 0;
  let updatedSmsFlags = 0;
  let updatedMissedFlags = 0;

  for (const candidate of dealCandidates) {
    processedDeals += 1;

    try {
      const activities = await collectActivities(accessToken, candidate.id, options.activityTypes);
      const evaluation = evaluateDeal(candidate, activities);

      if (evaluation.updates.length === 0) {
        continue;
      }

      dealsWithUpdates += 1;
      printDealEvaluation(evaluation, options.dryRun);

      if (!options.dryRun) {
        const properties: Partial<Record<DealTagField, '0' | '1'>> = {};
        for (const update of evaluation.updates) {
          properties[update.field] = update.nextValue;
          if (update.field === 'unread_sms_unresolved') {
            updatedSmsFlags += 1;
          } else {
            updatedMissedFlags += 1;
          }
        }

        await updateDeal(accessToken, candidate.id, properties);
        appliedDeals += 1;
      } else {
        for (const update of evaluation.updates) {
          if (update.field === 'unread_sms_unresolved') {
            updatedSmsFlags += 1;
          } else {
            updatedMissedFlags += 1;
          }
        }
      }
    } catch (error) {
      failedDeals += 1;
      console.error(`\nFailed to evaluate deal ${candidate.id}:`, error);
    }
  }

  console.log(
    `\nSummary: processed=${processedDeals} candidates=${dealCandidates.length} dealsWithUpdates=${dealsWithUpdates} ${options.dryRun ? 'plannedDeals' : 'appliedDeals'}=${options.dryRun ? dealsWithUpdates : appliedDeals} smsFlags=${updatedSmsFlags} missedFlags=${updatedMissedFlags} failedDeals=${failedDeals}`,
  );

  if (failedDeals > 0) {
    process.exit(1);
  }
}

main().catch((error) => {
  console.error('CLI failed:', error);
  process.exit(1);
});
