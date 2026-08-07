import type { InstagramBusinessWebhookConfig } from '../../infrastructure/webhooks/instagram.webhook.config';
import type { NormalizedInstagramEvent } from './instagram-webhook-events';
import type { HubSpotSyncResult } from './instagram-hubspot.shared';
import { CreateInstagramMessageNoteUseCase } from './create-instagram-message-note.use-case';
import { ResolveInstagramIdentityUseCase } from './resolve-instagram-identity.use-case';
import { SyncInstagramContactUseCase } from './sync-instagram-contact.use-case';
import { SyncInstagramDealUseCase } from './sync-instagram-deal.use-case';

export class SyncInstagramEventToHubSpotUseCase {
  constructor(
    private readonly resolveInstagramIdentityUseCase: ResolveInstagramIdentityUseCase,
    private readonly syncInstagramContactUseCase: SyncInstagramContactUseCase,
    private readonly syncInstagramDealUseCase: SyncInstagramDealUseCase,
    private readonly createInstagramMessageNoteUseCase: CreateInstagramMessageNoteUseCase,
    private readonly hubspotConfigured: () => boolean,
  ) {}

  async execute(
    event: NormalizedInstagramEvent,
    config: InstagramBusinessWebhookConfig,
  ): Promise<HubSpotSyncResult> {
    if (event.eventType !== 'instagram_message_incoming') {
      return {
        eventId: event.eventId,
        eventType: event.eventType,
        skipped: true,
        reason: 'non_direct_message',
      };
    }

    if (!event.text && event.attachmentUrls.length === 0) {
      return {
        eventId: event.eventId,
        eventType: event.eventType,
        skipped: true,
        reason: 'empty_message',
      };
    }

    if (!this.hubspotConfigured()) {
      return {
        eventId: event.eventId,
        eventType: event.eventType,
        skipped: true,
        reason: 'hubspot_not_configured',
      };
    }

    try {
      const identity = await this.resolveInstagramIdentityUseCase.execute(event, config);
      const contactResolution = await this.syncInstagramContactUseCase.execute(event, identity);
      const dealId = await this.syncInstagramDealUseCase.execute(
        event,
        config,
        contactResolution.identity,
        contactResolution.contactId,
      );
      const noteId = await this.createInstagramMessageNoteUseCase.execute(
        event,
        contactResolution.identity,
        dealId,
      );

      return {
        eventId: event.eventId,
        eventType: event.eventType,
        skipped: false,
        hubspotContactId: contactResolution.contactId,
        hubspotDealId: dealId,
        hubspotNoteId: noteId,
      };
    } catch (error) {
      return {
        eventId: event.eventId,
        eventType: event.eventType,
        skipped: false,
        error: error instanceof Error ? error.message : 'Unknown Instagram HubSpot sync error',
      };
    }
  }
}
