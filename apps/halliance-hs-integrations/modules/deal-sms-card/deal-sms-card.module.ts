import { AircallClient, HubSpotClient } from '@halliance/api-clients';
import { DealSmsCardController } from './infrastructure/http/deal-sms-card.controller';
import { ResolveDealSmsOptionsUseCase } from './application/use-cases/resolve-deal-sms-options.use-case';
import { SendDealSmsUseCase } from './application/use-cases/send-deal-sms.use-case';

export class DealSmsCardModule {
    public readonly controller: DealSmsCardController;

    constructor() {
        const hubspotClient = new HubSpotClient(process.env.HUBSPOT_ACCESS_TOKEN || '');
        const aircallClient = new AircallClient(process.env.AIRCALL_API_ID || '', process.env.AIRCALL_API_TOKEN || '');
        const resolveDealSmsOptionsUseCase = new ResolveDealSmsOptionsUseCase(hubspotClient);
        const sendDealSmsUseCase = new SendDealSmsUseCase(aircallClient, resolveDealSmsOptionsUseCase);

        this.controller = new DealSmsCardController(resolveDealSmsOptionsUseCase, sendDealSmsUseCase);
    }
}
