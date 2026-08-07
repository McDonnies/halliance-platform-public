import { HubSpotClient, MetaClient } from '@halliance/api-clients';
import { CreateInstagramMessageNoteUseCase } from './application/use-cases/create-instagram-message-note.use-case';
import { NormalizeMetaWebhookUseCase } from './application/use-cases/instagram-webhook-events';
import { ResolveInstagramIdentityUseCase } from './application/use-cases/resolve-instagram-identity.use-case';
import { SyncInstagramEventToHubSpotUseCase } from './application/use-cases/sync-instagram-event-to-hubspot.use-case';
import { SyncInstagramContactUseCase } from './application/use-cases/sync-instagram-contact.use-case';
import { SyncInstagramDealUseCase } from './application/use-cases/sync-instagram-deal.use-case';
import { InstagramWebhookSampleStore } from './infrastructure/storage/instagram-webhook-sample.store';
import { InstagramWebhookConfigRegistry } from './infrastructure/webhooks/instagram.webhook.config';
import { InstagramWebhookController } from './infrastructure/webhooks/instagram.webhook.controller';

export class InstagramHubSpotSyncModule {
  public readonly instagramWebhookController: InstagramWebhookController;

  constructor() {
    const configRegistry = InstagramWebhookConfigRegistry.fromEnv();
    const metaClient = new MetaClient();
    const hubspotClient = new HubSpotClient(
      process.env.HUBSPOT_INSTAGRAM_ACCESS_TOKEN || process.env.HUBSPOT_ACCESS_TOKEN || '',
    );
    const normalizeMetaWebhookUseCase = new NormalizeMetaWebhookUseCase();
    const resolveInstagramIdentityUseCase = new ResolveInstagramIdentityUseCase(metaClient);
    const syncInstagramContactUseCase = new SyncInstagramContactUseCase(hubspotClient);
    const syncInstagramDealUseCase = new SyncInstagramDealUseCase(hubspotClient);
    const createInstagramMessageNoteUseCase = new CreateInstagramMessageNoteUseCase(hubspotClient);
    const sampleStore = new InstagramWebhookSampleStore();
    const syncInstagramEventToHubSpotUseCase = new SyncInstagramEventToHubSpotUseCase(
      resolveInstagramIdentityUseCase,
      syncInstagramContactUseCase,
      syncInstagramDealUseCase,
      createInstagramMessageNoteUseCase,
      () => hubspotClient.isConfigured(),
    );

    this.instagramWebhookController = new InstagramWebhookController(
      configRegistry,
      metaClient,
      normalizeMetaWebhookUseCase,
      syncInstagramEventToHubSpotUseCase,
      sampleStore,
    );
  }
}
