import { HubSpotClient, HubSpotPublicClient } from '@halliance/api-clients';
import { EbayAccountRegistry } from '@shared/infrastructure/ebay/ebay-account-registry';
import { EbayWebhookController } from './infrastructure/webhooks/ebay.webhook.controller';
import { HubSpotEbayWebhookController } from './infrastructure/webhooks/hubspot-ebay.webhook.controller';
import { getEbayWebhookConfig } from './infrastructure/webhooks/ebay.webhook.config';
import { NewDealOrderUseCase } from './application/use-cases/new-deal-order.use-case';
import { ProcessEbayWebhookUseCase } from './application/use-cases/process-ebay-webhook.use-case';
import { MarketplaceAccountDeletionUseCase } from './application/use-cases/marketplace-account-deletion.use-case';
import { SendEbayMessageToHubspotUseCase } from './application/use-cases/send-ebay-message-to-hubspot.use-case';
import { SendHubSpotMessageToEbayUseCase } from './application/use-cases/send-hubspot-message-to-ebay.use-case';

export class EbayHubSpotSyncModule {
  public readonly ebayWebhookController: EbayWebhookController;
  public readonly hubspotWebhookController: HubSpotEbayWebhookController;

  constructor() {
    const ebayAccountRegistry = EbayAccountRegistry.fromEnv();
    const hubspotClient = new HubSpotClient(process.env.HUBSPOT_ACCESS_TOKEN || '');
    const hubspotPublicClient = new HubSpotPublicClient();
    const newDealOrderUseCase = new NewDealOrderUseCase(ebayAccountRegistry, hubspotClient);
    const sendEbayMessageToHubspotUseCase = new SendEbayMessageToHubspotUseCase(hubspotPublicClient, ebayAccountRegistry);
    const sendHubSpotMessageToEbayUseCase = new SendHubSpotMessageToEbayUseCase(hubspotPublicClient, ebayAccountRegistry);
    const ignoreMarketplaceAccountDeletionUseCase = new MarketplaceAccountDeletionUseCase();
    const processEbayWebhookUseCase = new ProcessEbayWebhookUseCase(
      newDealOrderUseCase,
      sendEbayMessageToHubspotUseCase,
      ignoreMarketplaceAccountDeletionUseCase,
    );

    this.ebayWebhookController = new EbayWebhookController(
      getEbayWebhookConfig(),
      processEbayWebhookUseCase,
    );
    this.hubspotWebhookController = new HubSpotEbayWebhookController(sendHubSpotMessageToEbayUseCase);
  }
}
