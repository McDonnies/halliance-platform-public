import type { EbayWebhookPayload } from './ebay-webhook.types';

export class MarketplaceAccountDeletionUseCase {
  async execute(_payload: EbayWebhookPayload): Promise<void> {}
}
