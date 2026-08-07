import { HubSpotClient } from '@halliance/api-clients';
import type { InstagramBusinessWebhookConfig } from '../../infrastructure/webhooks/instagram.webhook.config';
import type { NormalizedInstagramEvent } from './instagram-webhook-events';
import { buildDealDescription, buildDealName, type InstagramContactIdentity } from './instagram-hubspot.shared';

function isDealOpen(
  deal: { properties?: Record<string, string | null | undefined> },
  config: InstagramBusinessWebhookConfig,
): boolean {
  const properties = deal.properties || {};

  if (properties.hs_is_closed === 'true') {
    return false;
  }

  if (properties.dealstage && config.hubspotClosedDealStageIds?.includes(properties.dealstage)) {
    return false;
  }

  return true;
}

export class SyncInstagramDealUseCase {
  constructor(private readonly hubspotClient: HubSpotClient) {}

  async execute(
    event: NormalizedInstagramEvent,
    config: InstagramBusinessWebhookConfig,
    identity: InstagramContactIdentity,
    contactId: string,
  ): Promise<string> {
    const deals = await this.hubspotClient.searchDealsByAssociatedContact(contactId, {
      properties: ['dealname', 'pipeline', 'dealstage', 'hs_is_closed'],
      limit: 100,
    });

    if (!deals.ok) {
      throw new Error(deals.error);
    }

    const dealPrefix = 'Instagram';
    const existingDeal = deals.data.results.find((deal) => (
      (deal.properties?.dealname || '').startsWith(dealPrefix) && isDealOpen(deal, config)
    ));

    if (existingDeal?.id) {
      const updated = await this.hubspotClient.updateDeal(existingDeal.id, {
        properties: {
          dealname: buildDealName(config, identity),
          description: buildDealDescription(event, identity),
        },
      });

      if (!updated.ok) {
        throw new Error(updated.error);
      }

      return existingDeal.id;
    }

    const properties: Record<string, string> = {
      dealname: buildDealName(config, identity),
      description: buildDealDescription(event, identity),
    };

    if (config.hubspotDealPipeline) {
      properties.pipeline = config.hubspotDealPipeline;
    }

    if (config.hubspotDealStage) {
      properties.dealstage = config.hubspotDealStage;
    }

    const created = await this.hubspotClient.createDeal({ properties });

    if (!created.ok) {
      throw new Error(created.error);
    }

    const associated = await this.hubspotClient.associateObjectsDefault(
      'deals',
      created.data.id,
      'contacts',
      contactId,
    );

    if (!associated.ok) {
      throw new Error(associated.error);
    }

    return created.data.id;
  }
}
