import { HubSpotClient, ZohoSalesIqClient } from '@halliance/api-clients';
import { salesIqHubSpotLeadsLogger } from '@config/logger';
import { FormatSalesIqTranscriptUseCase } from './application/use-cases/format-salesiq-transcript.use-case';
import { ProcessSalesIqNewLeadUseCase } from './application/use-cases/process-salesiq-new-lead.use-case';
import { SalesIqNewLeadWebhookController } from './infrastructure/webhooks/salesiq-new-lead.webhook.controller';

export class SalesIqHubSpotLeadsModule {
    public readonly controller: SalesIqNewLeadWebhookController;

    constructor() {
        const hubspotClient = new HubSpotClient(process.env.HUBSPOT_ACCESS_TOKEN || '');
        const zohoSalesIqClient = new ZohoSalesIqClient(
            process.env.ZOHO_SALESIQ_SCREEN_NAME || '',
            {},
            salesIqHubSpotLeadsLogger,
        );
        const formatSalesIqTranscriptUseCase = new FormatSalesIqTranscriptUseCase();
        const processSalesIqNewLeadUseCase = new ProcessSalesIqNewLeadUseCase(
            hubspotClient,
            zohoSalesIqClient,
            formatSalesIqTranscriptUseCase,
        );

        this.controller = new SalesIqNewLeadWebhookController(processSalesIqNewLeadUseCase);
    }
}
