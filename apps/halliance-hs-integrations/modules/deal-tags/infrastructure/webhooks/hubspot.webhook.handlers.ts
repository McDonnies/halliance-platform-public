import { hubspotLogger } from '@config/logger';
import { HubSpotEmailWebhookHandlers } from './hubspot-email.webhook.handlers';

type HubSpotWebhookPayload = {
    subscriptionType?: string | null;
    objectTypeId?: string | number | null;
};

export class HubSpotDealTagsWebhookHandlers {
    constructor(
        private readonly emailHandlers: HubSpotEmailWebhookHandlers,
    ) {}

    async handle(payload: unknown): Promise<void> {
        const events = Array.isArray(payload) ? payload : [payload];

        const isEmailEvent = events.some((rawEvent) => {
            const event = rawEvent as HubSpotWebhookPayload;
            const subscriptionType = event.subscriptionType?.trim() || '';
            const objectTypeId = event.objectTypeId == null ? '' : String(event.objectTypeId).trim();

            return subscriptionType === 'email.creation'
                || (subscriptionType === 'object.creation' && objectTypeId === '0-49');
        });

        if (isEmailEvent) {
            await this.emailHandlers.handle(payload);
            return;
        }

        for (const rawEvent of events) {
            const event = rawEvent as HubSpotWebhookPayload;
            hubspotLogger.info(
                {
                    subscriptionType: event.subscriptionType?.trim() || '',
                    objectTypeId: event.objectTypeId ?? null,
                },
                'Ignoring unsupported HubSpot deal-tags webhook',
            );
        }
    }
}
