import { FastifyRequest } from 'fastify';
import { BaseWebhookController } from '@shared/infrastructure/webhooks/webhook.controller';
import { AircallWebhookHandlers } from './aircall.webhook.handlers';

export class AircallWebhookController extends BaseWebhookController {
    constructor(private readonly handlers: AircallWebhookHandlers) {
        super();
    }

    protected async process(payload: any, _request?: FastifyRequest): Promise<void> {
        await this.handlers.handle(payload);
    }
}
