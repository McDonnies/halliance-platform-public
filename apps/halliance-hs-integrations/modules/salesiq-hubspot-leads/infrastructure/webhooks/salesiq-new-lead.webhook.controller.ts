import { FastifyRequest } from 'fastify';
import { salesIqHubSpotLeadsLogger } from '@config/logger';
import { BaseWebhookController } from '@shared/infrastructure/webhooks/webhook.controller';
import { ProcessSalesIqNewLeadUseCase } from '../../application/use-cases/process-salesiq-new-lead.use-case';
import type { SalesIqWebhookPayload } from '../../application/use-cases/salesiq-webhook.types';

export class SalesIqNewLeadWebhookController extends BaseWebhookController {
    constructor(private readonly processSalesIqNewLeadUseCase: ProcessSalesIqNewLeadUseCase) {
        super();
    }

    protected async process(payload: SalesIqWebhookPayload, _request?: FastifyRequest): Promise<void> {
        salesIqHubSpotLeadsLogger.info({ payload }, 'Received SalesIQ webhook payload');
        await this.processSalesIqNewLeadUseCase.execute(payload);
    }

    protected override getLogger() {
        return salesIqHubSpotLeadsLogger;
    }
}
