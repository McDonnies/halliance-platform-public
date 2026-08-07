import {
  HubSpotClient,
  type HubSpotGenericObjectProperties,
  type HubSpotLogger,
  type HubSpotObjectSchema,
  type HubSpotRequestResult,
  type HubSpotSearchFilter,
} from '@halliance/api-clients';
import type {
  DailyDealSnapshotConfig,
  DailySnapshotDealProperties,
  DailySnapshotDealRecord,
  DailySnapshotRecord,
} from '../../domain/daily-deal-snapshot.types';

const DEAL_PROPERTIES = [
  'dealname',
  'hubspot_owner_id',
  'hubspot_team_id',
  'dealstage',
  'pipeline',
  'createdate',
  'notes_last_updated',
  'hs_notes_last_activity',
  'hs_is_closed',
  'missed_call_unresolved',
  'unread_sms_unresolved',
  'design_status',
] as const;
export class DailyDealSnapshotHubSpotApi extends HubSpotClient {
  constructor(
    token = process.env.HUBSPOT_ACCESS_TOKEN ?? '',
    logger: HubSpotLogger = console,
    private readonly config?: DailyDealSnapshotConfig,
  ) {
    super(token, logger);
  }

  async loadSnapshotMetadataFromPortal(): Promise<HubSpotRequestResult<{
    schema: HubSpotObjectSchema;
    associationTypeId: number | null;
  }>> {
    const objectTypeId = this.requireConfig().objectTypeId;
    const [schemaResult, labelsResult] = await Promise.all([
      this.getObjectSchema(objectTypeId),
      this.getAssociationLabels(objectTypeId, 'deals'),
    ]);

    if (!schemaResult.ok) {
      return schemaResult;
    }

    if (!labelsResult.ok) {
      return labelsResult;
    }

    return {
      ok: true,
      status: 200,
      data: {
        schema: schemaResult.data,
        associationTypeId:
          labelsResult.data.results?.find((item) => item.typeId === this.requireConfig().snapshotToDealAssociationTypeId)?.typeId ?? null,
      },
    };
  }

  async searchOpenSalesDealsForSnapshot(limit?: number): Promise<DailySnapshotDealRecord[]> {
    const config = this.requireConfig();
    const deals: DailySnapshotDealRecord[] = [];
    const normalizedLimit = typeof limit === 'number' && Number.isFinite(limit) && limit > 0
      ? Math.floor(limit)
      : null;
    const filters: HubSpotSearchFilter[] = [
      {
        propertyName: 'pipeline',
        operator: 'EQ',
        value: config.salesPipelineId,
      },
      {
        propertyName: 'hs_is_closed',
        operator: 'EQ',
        value: 'false',
      },
      {
        propertyName: 'hubspot_owner_id',
        operator: 'HAS_PROPERTY',
      },
      {
        propertyName: 'hubspot_team_id',
        operator: 'IN',
        values: config.teamIds,
      },
    ];

    if (config.excludedStageIds.length > 0) {
      filters.push({
        propertyName: 'dealstage',
        operator: 'NOT_IN',
        values: config.excludedStageIds,
      });
    }

    let after = '';

    do {
      const pageLimit = normalizedLimit == null
        ? 100
        : Math.min(100, Math.max(1, normalizedLimit - deals.length));

      const result = await this.searchObjects<DailySnapshotDealProperties>('deals', {
        filterGroups: [
          {
            filters,
          },
        ],
        properties: [...DEAL_PROPERTIES],
        limit: pageLimit,
        ...(after ? { after } : {}),
      });

      if (!result.ok) {
        throw new Error(`Failed to search candidate deals: ${result.error}`);
      }

      deals.push(...result.data.results.map((record) => ({
        id: record.id,
        properties: record.properties,
      })));

      if (normalizedLimit != null && deals.length >= normalizedLimit) {
        return deals.slice(0, normalizedLimit);
      }

      after = result.data.paging?.next?.after?.trim() || '';
    } while (after);

    return deals;
  }

  async loadOwnersMap(ownerIds: string[]): Promise<Map<string, string>> {
    const result = new Map<string, string>();

    await Promise.all(
      [...new Set(ownerIds.map((item) => item.trim()).filter(Boolean))].map(async (ownerId) => {
        const ownerResult = await this.getOwnerById(ownerId);
        if (!ownerResult.ok) {
          return;
        }

        const firstName = ownerResult.data.firstName?.trim() || '';
        const lastName = ownerResult.data.lastName?.trim() || '';
        const fullName = `${firstName} ${lastName}`.trim();
        result.set(ownerId, fullName || ownerResult.data.email?.trim() || ownerId);
      }),
    );

    return result;
  }

  async findSnapshotByName(snapshotName: string): Promise<DailySnapshotRecord | null> {
    const config = this.requireConfig();
    const normalizedSnapshotName = snapshotName.trim();
    if (!normalizedSnapshotName) {
      return null;
    }

    const result = await this.searchObjects(config.objectTypeId, {
      filterGroups: [
        {
          filters: [
            {
              propertyName: config.fieldNames.snapshotName,
              operator: 'EQ',
              value: normalizedSnapshotName,
            },
          ],
        },
      ],
      properties: [config.fieldNames.snapshotName],
      limit: 1,
    });

    if (!result.ok) {
      throw new Error(`Failed to search daily snapshot by name ${normalizedSnapshotName}: ${result.error}`);
    }

    const record = result.data.results[0];
    if (!record) {
      return null;
    }

    return {
      id: record.id,
      properties: record.properties,
    };
  }

  async createDailySnapshot(properties: HubSpotGenericObjectProperties): Promise<DailySnapshotRecord> {
    const config = this.requireConfig();
    const result = await this.createObject(config.objectTypeId, { properties });

    if (!result.ok) {
      throw new Error(`Failed to create daily snapshot: ${result.error}`);
    }

    return {
      id: result.data.id,
      properties: result.data.properties,
    };
  }

  async createOrUpdateDailySnapshot(
    snapshotName: string,
    properties: HubSpotGenericObjectProperties,
  ): Promise<{ mode: 'created' | 'updated'; snapshot: DailySnapshotRecord }> {
    const config = this.requireConfig();
    const createResult = await this.createObject(config.objectTypeId, { properties });

    if (createResult.ok) {
      return {
        mode: 'created',
        snapshot: {
          id: createResult.data.id,
          properties: createResult.data.properties,
        },
      };
    }

    const isConflict =
      createResult.status === 409 ||
      /already has that value|duplicate|conflict/i.test(createResult.error);

    if (!isConflict) {
      throw new Error(`Failed to create daily snapshot: ${createResult.error}`);
    }

    const existingSnapshot = await this.findSnapshotByName(snapshotName);
    if (!existingSnapshot) {
      throw new Error(`Daily snapshot conflict detected but existing record was not found for ${snapshotName}`);
    }

    const updateResult = await this.updateObject(config.objectTypeId, existingSnapshot.id, properties);
    if (!updateResult.ok) {
      throw new Error(`Failed to update daily snapshot ${existingSnapshot.id}: ${updateResult.error}`);
    }

    return {
      mode: 'updated',
      snapshot: {
        id: updateResult.data.id,
        properties: updateResult.data.properties,
      },
    };
  }

  async updateDailySnapshot(snapshotId: string, properties: HubSpotGenericObjectProperties): Promise<DailySnapshotRecord> {
    const config = this.requireConfig();
    const result = await this.updateObject(config.objectTypeId, snapshotId, properties);

    if (!result.ok) {
      throw new Error(`Failed to update daily snapshot ${snapshotId}: ${result.error}`);
    }

    return {
      id: result.data.id,
      properties: result.data.properties,
    };
  }

  async associateSnapshotToDeal(snapshotId: string, dealId: string): Promise<void> {
    const config = this.requireConfig();
    const result = await this.associateObjectsByTypeId(
      config.objectTypeId,
      snapshotId,
      'deals',
      dealId,
      config.snapshotToDealAssociationCategory,
      config.snapshotToDealAssociationTypeId,
    );

    if (!result.ok) {
      throw new Error(`Failed to associate daily snapshot ${snapshotId} to deal ${dealId}: ${result.error}`);
    }
  }

  private normalizeProperty(value: string | null | undefined): string {
    return typeof value === 'string' ? value.trim() : '';
  }

  private requireConfig(): DailyDealSnapshotConfig {
    if (!this.config) {
      throw new Error('Daily deal snapshot config was not provided');
    }

    return this.config;
  }
}
