import { FastifyRequest } from 'fastify';
import { BaseWebhookController } from '@shared/infrastructure/webhooks/webhook.controller';
import { HubSpotWebhookHandlers } from './hubspot.webhook.handlers';

export class HubSpotWebhookController extends BaseWebhookController {
    constructor(private readonly handlers: HubSpotWebhookHandlers) {
        super();
    }

    protected async process(payload: any, _request?: FastifyRequest): Promise<void> {
        await this.handlers.handle(payload);
    }
}
