import { HubSpotClient } from '@halliance/api-clients';
import { getErrorContext, logger } from '@config/logger';
import { DealUpdateLockService } from '@shared/infrastructure/locks/deal-update-lock.service';
import { WebhookDedupeLockService } from '@shared/infrastructure/locks/webhook-dedupe-lock.service';
import { QueueService } from '@shared/infrastructure/queue/queue';
import { Job } from 'bullmq';
import { SyncAircallCallDealTagsUseCase } from './application/use-cases/sync-aircall-call-deal-tags.use-case';
import { AircallCallWebhookHandlers } from './infrastructure/webhooks/aircall-call.webhook.handlers';
import { SyncHubSpotEmailDealTagsUseCase } from './application/use-cases/sync-hubspot-email-deal-tags.use-case';
import { SyncAircallSmsDealTagsUseCase } from './application/use-cases/sync-aircall-sms-deal-tags.use-case';
import { AircallMessageWebhookHandlers } from './infrastructure/webhooks/aircall-message.webhook.handlers';
import { AircallDealTagsWebhookController } from './infrastructure/webhooks/aircall.webhook.controller';
import { AircallDealTagsWebhookHandlers } from './infrastructure/webhooks/aircall.webhook.handlers';
import { HubSpotDealTagsWebhookController } from './infrastructure/webhooks/hubspot.webhook.controller';
import { HubSpotDealTagsWebhookHandlers } from './infrastructure/webhooks/hubspot.webhook.handlers';
import { HubSpotEmailWebhookHandlers } from './infrastructure/webhooks/hubspot-email.webhook.handlers';

export class DealTagsModule {
    public aircallWebhookController: AircallDealTagsWebhookController;
    public hubspotWebhookController: HubSpotDealTagsWebhookController;

    constructor(queueService: QueueService) {
        const hubspotClient = new HubSpotClient(process.env.HUBSPOT_ACCESS_TOKEN || '');
        const dealUpdateLockService = new DealUpdateLockService(queueService.getRedisConnection());
        const webhookDedupeLockService = new WebhookDedupeLockService(queueService.getRedisConnection());
        const syncAircallCallDealTagsUseCase = new SyncAircallCallDealTagsUseCase(hubspotClient, dealUpdateLockService);
        const syncAircallSmsDealTagsUseCase = new SyncAircallSmsDealTagsUseCase(hubspotClient, dealUpdateLockService);
        const syncHubSpotEmailDealTagsUseCase = new SyncHubSpotEmailDealTagsUseCase(hubspotClient, dealUpdateLockService);

        const isFinalAttempt = (job: Job): boolean => {
            const attempts = typeof job.opts.attempts === 'number' ? job.opts.attempts : 1;
            return job.attemptsMade + 1 >= attempts;
        };

        queueService.createWorker('sync-deal-tags-aircall-call', async (job) => {
            try {
                await syncAircallCallDealTagsUseCase.execute(job.data);
                if (job.data.callId != null) {
                    await webhookDedupeLockService.markProcessed('aircall', 'call', job.data.event, String(job.data.callId));
                    await webhookDedupeLockService.releaseInFlight('aircall', 'call', job.data.event, String(job.data.callId));
                }
            } catch (error) {
                if (job.data.callId != null && isFinalAttempt(job)) {
                    await webhookDedupeLockService.releaseInFlight('aircall', 'call', job.data.event, String(job.data.callId));
                }
                logger.error({ ...getErrorContext(error), jobData: job.data }, 'Error processing Aircall Call deal tags sync job');
                throw error;
            }
        });

        queueService.createWorker('sync-deal-tags-aircall-message', async (job) => {
            try {
                await syncAircallSmsDealTagsUseCase.execute(job.data);
                if (job.data.messageId) {
                    await webhookDedupeLockService.markProcessed('aircall', 'message', job.data.event, job.data.messageId);
                    await webhookDedupeLockService.releaseInFlight('aircall', 'message', job.data.event, job.data.messageId);
                }
            } catch (error) {
                if (job.data.messageId && isFinalAttempt(job)) {
                    await webhookDedupeLockService.releaseInFlight('aircall', 'message', job.data.event, job.data.messageId);
                }
                logger.error({ ...getErrorContext(error), jobData: job.data }, 'Error processing Aircall SMS deal tags sync job');
                throw error;
            }
        });

        queueService.createWorker('sync-deal-tags-hubspot-email', async (job) => {
            try {
                await syncHubSpotEmailDealTagsUseCase.execute(job.data);
                if (job.data.emailId) {
                    await webhookDedupeLockService.markProcessed('hubspot', 'email', job.data.subscriptionType ?? 'email.creation', job.data.emailId);
                    await webhookDedupeLockService.releaseInFlight('hubspot', 'email', job.data.subscriptionType ?? 'email.creation', job.data.emailId);
                }
            } catch (error) {
                if (job.data.emailId && isFinalAttempt(job)) {
                    await webhookDedupeLockService.releaseInFlight('hubspot', 'email', job.data.subscriptionType ?? 'email.creation', job.data.emailId);
                }
                logger.error({ ...getErrorContext(error), jobData: job.data }, 'Error processing HubSpot email deal tags sync job');
                throw error;
            }
        });

        const aircallCallHandlers = new AircallCallWebhookHandlers(queueService, webhookDedupeLockService);
        const aircallMessageHandlers = new AircallMessageWebhookHandlers(queueService, webhookDedupeLockService);
        const aircallWebhookHandlers = new AircallDealTagsWebhookHandlers(
            aircallCallHandlers,
            aircallMessageHandlers,
        );
        const hubspotEmailWebhookHandlers = new HubSpotEmailWebhookHandlers(queueService);
        const hubspotWebhookHandlers = new HubSpotDealTagsWebhookHandlers(hubspotEmailWebhookHandlers);
        this.aircallWebhookController = new AircallDealTagsWebhookController(aircallWebhookHandlers);
        this.hubspotWebhookController = new HubSpotDealTagsWebhookController(hubspotWebhookHandlers);
    }
}
