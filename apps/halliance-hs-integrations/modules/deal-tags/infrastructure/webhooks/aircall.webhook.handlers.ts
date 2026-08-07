import { aircallLogger } from '@config/logger';
import { AircallCallWebhookHandlers } from './aircall-call.webhook.handlers';
import { AircallMessageWebhookHandlers } from './aircall-message.webhook.handlers';

type AircallWebhookPayload = {
    resource?: string | null;
    event?: string | null;
};

export class AircallDealTagsWebhookHandlers {
    constructor(
        private readonly callHandlers: AircallCallWebhookHandlers,
        private readonly messageHandlers: AircallMessageWebhookHandlers,
    ) {}

    async handle(payload: unknown): Promise<void> {
        const event = payload as AircallWebhookPayload;
        const resource = event.resource?.trim() || '';

        if (resource === 'call') {
            await this.callHandlers.handle(payload);
            return;
        }

        if (resource === 'message') {
            await this.messageHandlers.handle(payload);
            return;
        }

        aircallLogger.info({ resource, event: event.event?.trim() || '' }, 'Ignoring unsupported Aircall deal-tags webhook');
    }
}
