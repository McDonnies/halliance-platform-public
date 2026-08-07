import { FastifyRequest } from 'fastify';
import { BaseWebhookController } from '@shared/infrastructure/webhooks/webhook.controller';
import { AircallDealTagsWebhookHandlers } from './aircall.webhook.handlers';

export class AircallDealTagsWebhookController extends BaseWebhookController {
    constructor(private readonly handlers: AircallDealTagsWebhookHandlers) {
        super();
    }

    protected async process(payload: any, _request?: FastifyRequest): Promise<void> {
        await this.handlers.handle(payload);
    }
}
