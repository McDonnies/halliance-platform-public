import 'dotenv/config';
import Fastify from 'fastify';
import { AircallClient } from '@halliance/api-clients';
import { getErrorContext, logger } from '@config/logger';
import { QueueService } from '@shared/infrastructure/queue/queue';
import { AircallOwnerSyncModule } from '@modules/aircall-owner-sync/aircall-owner-sync.module';
import { DealTagsModule } from '@modules/deal-tags/deal-tags.module';
import { DailyDealSnapshotModule } from '@modules/daily-deal-snapshot/daily-deal-snapshot.module';
import { EbayHubSpotSyncModule } from '@modules/ebay-hubspot-sync/ebay-hubspot-sync.module';
import { DealSmsCardModule } from '@modules/deal-sms-card/deal-sms-card.module';
import { InstagramHubSpotSyncModule } from '@modules/instagram-hubspot-sync/instagram-hubspot-sync.module';
import { SalesIqHubSpotLeadsModule } from '@modules/salesiq-hubspot-leads/salesiq-hubspot-leads.module';
import { registerApiRoutes } from './routes/api.routes';

async function start() {
    const fastify = Fastify({ logger: true });

    fastify.get('/health', async () => ({
        status: 'ok',
    }));

    const queueService = new QueueService();
    const aircallOwnerSyncModule = new AircallOwnerSyncModule(queueService);
    const dealTagsModule = new DealTagsModule(queueService);
    const ebayHubSpotSyncModule = new EbayHubSpotSyncModule();
    const dealSmsCardModule = new DealSmsCardModule();
    const instagramHubSpotSyncModule = new InstagramHubSpotSyncModule();
    const salesIqHubSpotLeadsModule = new SalesIqHubSpotLeadsModule();
    const aircallClient = new AircallClient(process.env.AIRCALL_API_ID || '', process.env.AIRCALL_API_TOKEN || '');
    const shouldStartSnapshotCron = (process.env.SNAPSHOT_CRON_ENABLED ?? '').trim().toLowerCase() === 'true';

    if (shouldStartSnapshotCron) {
        try {
            const dailyDealSnapshotModule = new DailyDealSnapshotModule();
            dailyDealSnapshotModule.startCron();
        } catch (error) {
            logger.warn(
                {
                    ...getErrorContext(error),
                },
                'Daily deal snapshot cron is disabled because its configuration is incomplete',
            );
        }
    }

    await registerApiRoutes(fastify, {
        aircallClient,
        aircallWebhookController: aircallOwnerSyncModule.aircallWebhookController,
        aircallDealTagsWebhookController: dealTagsModule.aircallWebhookController,
        hubspotDealTagsWebhookController: dealTagsModule.hubspotWebhookController,
        hubspotWebhookController: aircallOwnerSyncModule.controller,
        ebayWebhookController: ebayHubSpotSyncModule.ebayWebhookController,
        hubspotEbayWebhookController: ebayHubSpotSyncModule.hubspotWebhookController,
        dealSmsCardController: dealSmsCardModule.controller,
        instagramWebhookController: instagramHubSpotSyncModule.instagramWebhookController,
        salesIqNewLeadWebhookController: salesIqHubSpotLeadsModule.controller,
    });

    await fastify.listen({ port: Number(process.env.PORT || 3004) });
}

start().catch((error) => {
    console.error(error);
    process.exit(1);
});
