import { hubspotLogger } from '@config/logger';
import { WebhookDedupeLockService } from '@shared/infrastructure/locks/webhook-dedupe-lock.service';
import { QueueService } from '@shared/infrastructure/queue/queue';

type HubSpotWebhookEvent = {
    subscriptionType?: string;
    objectId?: string | number;
    objectTypeId?: string | number;
};

export class HubSpotEmailWebhookHandlers {
    private readonly webhookDedupeLockService: WebhookDedupeLockService;
    private readonly hubSpotEmailObjectTypeId = '0-49';

    constructor(private readonly queueService: QueueService) {
        this.webhookDedupeLockService = new WebhookDedupeLockService(queueService.getRedisConnection());
    }

    private isEmailCreationEvent(event: HubSpotWebhookEvent): boolean {
        const subscriptionType = event.subscriptionType?.trim() || '';
        const objectTypeId = event.objectTypeId == null ? '' : String(event.objectTypeId).trim();

        return subscriptionType === 'email.creation'
            || (subscriptionType === 'object.creation' && objectTypeId === this.hubSpotEmailObjectTypeId);
    }

    async handle(payload: unknown): Promise<void> {
        const events = Array.isArray(payload) ? payload : [payload];

        for (const rawEvent of events) {
            const event = rawEvent as HubSpotWebhookEvent;
            const subscriptionType = event.subscriptionType?.trim() || '';

            if (!this.isEmailCreationEvent(event)) {
                hubspotLogger.info({ subscriptionType, objectTypeId: event.objectTypeId ?? null }, 'Ignoring unsupported HubSpot deal tags webhook');
                continue;
            }

            const emailId = event.objectId == null ? '' : String(event.objectId).trim();
            if (!emailId) {
                hubspotLogger.info({ subscriptionType, objectTypeId: event.objectTypeId ?? null }, 'Skipping HubSpot email creation without objectId');
                continue;
            }

            if (await this.webhookDedupeLockService.isProcessed('hubspot', 'email', subscriptionType, emailId)) {
                hubspotLogger.info({ emailId, subscriptionType }, 'Skipping duplicate processed HubSpot email webhook');
                continue;
            }

            const acquired = await this.webhookDedupeLockService.acquireInFlight('hubspot', 'email', subscriptionType, emailId);
            if (!acquired) {
                hubspotLogger.info({ emailId, subscriptionType }, 'Skipping in-flight duplicate HubSpot email webhook');
                continue;
            }

            try {
                await this.queueService.add('sync-deal-tags-hubspot-email', {
                    emailId,
                    subscriptionType,
                });
            } catch (error) {
                await this.webhookDedupeLockService.releaseInFlight('hubspot', 'email', subscriptionType, emailId);
                throw error;
            }

            hubspotLogger.info(
                { emailId, subscriptionType, objectTypeId: event.objectTypeId ?? null },
                'HubSpot email deal tags sync job added to queue',
            );
        }
    }
}
