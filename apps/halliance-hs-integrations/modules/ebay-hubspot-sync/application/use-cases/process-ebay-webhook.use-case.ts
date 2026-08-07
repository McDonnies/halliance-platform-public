import { logger } from '@config/logger';
import { NewDealOrderUseCase } from './new-deal-order.use-case';
import { MarketplaceAccountDeletionUseCase } from './marketplace-account-deletion.use-case';
import { SendEbayMessageToHubspotUseCase } from './send-ebay-message-to-hubspot.use-case';
import type { EbayWebhookContext, EbayWebhookPayload } from './ebay-webhook.types';

export const EBAY_ORDER_CONFIRMATION_TOPIC = 'ORDER_CONFIRMATION';
export const EBAY_MARKETPLACE_ACCOUNT_DELETION_TOPIC = 'MARKETPLACE_ACCOUNT_DELETION';
export const EBAY_NEW_MESSAGE_TOPIC = 'NEW_MESSAGE';

export class ProcessEbayWebhookUseCase {
  constructor(
    private readonly newDealOrderUseCase: NewDealOrderUseCase,
    private readonly sendEbayMessageToHubspotUseCase: SendEbayMessageToHubspotUseCase,
    private readonly ignoreMarketplaceAccountDeletionUseCase: MarketplaceAccountDeletionUseCase,
  ) {}

  async execute(payload: EbayWebhookPayload, context: EbayWebhookContext = {}): Promise<void> {
    const topic = payload.metadata?.topic?.trim();

    if (topic === EBAY_ORDER_CONFIRMATION_TOPIC) {
      await this.newDealOrderUseCase.execute(payload, context);
      return;
    }

    if (topic === EBAY_NEW_MESSAGE_TOPIC) {
      await this.sendEbayMessageToHubspotUseCase.execute(payload, context);
      return;
    }

    if (topic === EBAY_MARKETPLACE_ACCOUNT_DELETION_TOPIC) {
      await this.ignoreMarketplaceAccountDeletionUseCase.execute(payload);
      return;
    }

    logger.info({ topic, metadata: payload.metadata }, 'Ignoring unsupported eBay webhook topic');
  }
}
