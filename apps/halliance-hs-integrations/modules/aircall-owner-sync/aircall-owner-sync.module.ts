import { AircallClient, AircallHttpClient, HubSpotClient } from '@halliance/api-clients';
import { AircallAiCallMarkerService } from '@shared/infrastructure/locks/aircall-ai-call-marker.service';
import { AircallFirstResponseStateService } from '@shared/infrastructure/locks/aircall-first-response-state.service';
import { DedupeLockService } from '@shared/infrastructure/locks/dedupe-lock.service';
import { QueueService } from '@shared/infrastructure/queue/queue';
import { getErrorContext, logger } from '@config/logger';
import { AircallWebhookController } from './infrastructure/webhooks/aircall.webhook.controller';
import { AircallWebhookHandlers } from './infrastructure/webhooks/aircall.webhook.handlers';
import { HubSpotWebhookController } from './infrastructure/webhooks/hubspot.webhook.controller';
import { HubSpotWebhookHandlers } from './infrastructure/webhooks/hubspot.webhook.handlers';
import { SyncAircallFirstResponseOwnerUseCase } from './application/use-cases/sync-aircall-first-response-owner.use-case';
import { SyncAircallOwnerToHubSpotUseCase } from './application/use-cases/sync-aircall-owner-to-hubspot.use-case';
import { SyncHubSpotEmailFirstResponseOwnerUseCase } from './application/use-cases/sync-hubspot-email-first-response-owner.use-case';
import { SyncHubSpotDealOwnerUseCase } from './application/use-cases/sync-hubspot-deal-owner.use-case';
import { SyncHubSpotOwnerToAircallUseCase } from './application/use-cases/sync-hubspot-owner-to-aircall.use-case';

export class AircallOwnerSyncModule {
    public aircallWebhookController: AircallWebhookController;
    public controller: HubSpotWebhookController;

    constructor(queueService: QueueService) {
        const hubspotClient = new HubSpotClient(process.env.HUBSPOT_ACCESS_TOKEN || '');
        const aircallClient = new AircallClient(process.env.AIRCALL_API_ID || '', process.env.AIRCALL_API_TOKEN || '');
        const aircallHttpClient = new AircallHttpClient(
            process.env.AIRCALL_HTTP_EMAIL || '',
            process.env.AIRCALL_HTTP_PASSWORD || '',
        );
        const dedupeLockService = new DedupeLockService(queueService.getRedisConnection());
        const aircallAiCallMarkerService = new AircallAiCallMarkerService(queueService.getRedisConnection());
        const aircallFirstResponseStateService = new AircallFirstResponseStateService(queueService.getRedisConnection());
        const hubspotToAircallUseCase = new SyncHubSpotOwnerToAircallUseCase(
            hubspotClient,
            aircallClient,
            aircallHttpClient,
            dedupeLockService,
        );
        const aircallToHubspotUseCase = new SyncAircallOwnerToHubSpotUseCase(
            hubspotClient,
            aircallHttpClient,
            dedupeLockService,
        );
        const firstResponseOwnerUseCase = new SyncAircallFirstResponseOwnerUseCase(
            hubspotClient,
            aircallHttpClient,
            aircallAiCallMarkerService,
            aircallFirstResponseStateService,
            queueService,
        );
        const hubspotEmailFirstResponseOwnerUseCase = new SyncHubSpotEmailFirstResponseOwnerUseCase(
            hubspotClient,
            aircallFirstResponseStateService,
            queueService,
        );
        const hubspotDealOwnerUseCase = new SyncHubSpotDealOwnerUseCase(
            hubspotClient,
            hubspotToAircallUseCase,
            dedupeLockService,
        );

        queueService.createWorker('sync-owner-hubspot-to-aircall', async (job) => {
            try {
                await hubspotToAircallUseCase.execute(job.data);
            } catch (error) {
                logger.error({ ...getErrorContext(error), jobData: job.data }, 'Error processing HubSpot to Aircall owner sync job');
                throw error;
            }
        });

        queueService.createWorker('sync-owner-aircall-to-hubspot', async (job) => {
            try {
                await aircallToHubspotUseCase.execute(job.data);
            } catch (error) {
                logger.error({ ...getErrorContext(error), jobData: job.data }, 'Error processing Aircall to HubSpot owner sync job');
                throw error;
            }
        });

        queueService.createWorker('sync-owner-aircall-first-response', async (job) => {
            try {
                await firstResponseOwnerUseCase.execute(job.data);
            } catch (error) {
                logger.error({ ...getErrorContext(error), jobData: job.data }, 'Error processing Aircall first response owner sync job');
                throw error;
            }
        });

        queueService.createWorker('sync-owner-hubspot-deal', async (job) => {
            try {
                await hubspotDealOwnerUseCase.execute(job.data);
            } catch (error) {
                logger.error({ ...getErrorContext(error), jobData: job.data }, 'Error processing HubSpot deal owner sync job');
                throw error;
            }
        });

        queueService.createWorker('sync-owner-hubspot-email-first-response', async (job) => {
            try {
                await hubspotEmailFirstResponseOwnerUseCase.execute(job.data);
            } catch (error) {
                logger.error({ ...getErrorContext(error), jobData: job.data }, 'Error processing HubSpot email first response owner sync job');
                throw error;
            }
        });

        const aircallHandlers = new AircallWebhookHandlers(queueService, aircallAiCallMarkerService);
        const handlers = new HubSpotWebhookHandlers(queueService);
        this.aircallWebhookController = new AircallWebhookController(aircallHandlers);
        this.controller = new HubSpotWebhookController(handlers);
    }
}
