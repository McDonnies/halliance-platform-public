import { FastifyRequest } from 'fastify';
import { BaseWebhookController } from '@shared/infrastructure/webhooks/webhook.controller';
import { HubSpotDealTagsWebhookHandlers } from './hubspot.webhook.handlers';

export class HubSpotDealTagsWebhookController extends BaseWebhookController {
    constructor(private readonly handlers: HubSpotDealTagsWebhookHandlers) {
        super();
    }

    protected async process(payload: any, _request?: FastifyRequest): Promise<void> {
        await this.handlers.handle(payload);
    }
}
