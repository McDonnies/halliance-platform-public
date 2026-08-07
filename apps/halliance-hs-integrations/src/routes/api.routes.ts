import { FastifyInstance } from 'fastify';
import type { AircallClient } from '@halliance/api-clients';
import type { AircallWebhookController } from '@modules/aircall-owner-sync/infrastructure/webhooks/aircall.webhook.controller';
import type { HubSpotWebhookController } from '@modules/aircall-owner-sync/infrastructure/webhooks/hubspot.webhook.controller';
import type { AircallDealTagsWebhookController } from '@modules/deal-tags/infrastructure/webhooks/aircall.webhook.controller';
import type { HubSpotDealTagsWebhookController } from '@modules/deal-tags/infrastructure/webhooks/hubspot.webhook.controller';
import type { EbayWebhookController } from '@modules/ebay-hubspot-sync/infrastructure/webhooks/ebay.webhook.controller';
import type { HubSpotEbayWebhookController } from '@modules/ebay-hubspot-sync/infrastructure/webhooks/hubspot-ebay.webhook.controller';
import type { DealSmsCardController } from '@modules/deal-sms-card/infrastructure/http/deal-sms-card.controller';
import type { InstagramWebhookController } from '@modules/instagram-hubspot-sync/infrastructure/webhooks/instagram.webhook.controller';
import type { SalesIqNewLeadWebhookController } from '@modules/salesiq-hubspot-leads/infrastructure/webhooks/salesiq-new-lead.webhook.controller';

type Controllers = {
    aircallClient: AircallClient;
    aircallWebhookController: AircallWebhookController;
    aircallDealTagsWebhookController: AircallDealTagsWebhookController;
    hubspotDealTagsWebhookController: HubSpotDealTagsWebhookController;
    hubspotWebhookController: HubSpotWebhookController;
    ebayWebhookController: EbayWebhookController;
    hubspotEbayWebhookController: HubSpotEbayWebhookController;
    dealSmsCardController: DealSmsCardController;
    instagramWebhookController: InstagramWebhookController;
    salesIqNewLeadWebhookController: SalesIqNewLeadWebhookController;
};

export async function registerInstagramRoutes(
    fastify: FastifyInstance,
    instagramWebhookController: InstagramWebhookController,
) {
    fastify.get('/api/instagram/webhook-samples', (request, reply) => {
        return instagramWebhookController.listSamples(request, reply);
    });

    fastify.get('/webhook/instagram/:businessKey/meta', (request, reply) => {
        return instagramWebhookController.verifyEndpoint(request, reply);
    });

    fastify.post('/webhook/instagram/:businessKey/meta', (request, reply) => {
        return instagramWebhookController.handle(request, reply);
    });

    fastify.get('/webhook/instagram/meta', (request, reply) => {
        return instagramWebhookController.verifyEndpoint(request, reply);
    });

    fastify.post('/webhook/instagram/meta', (request, reply) => {
        return instagramWebhookController.handle(request, reply);
    });
}

export async function registerApiRoutes(fastify: FastifyInstance, controllers: Controllers) {
    fastify.get('/api/aircall/users', async (request, reply) => {
        const query = request.query as { page?: string; per_page?: string };
        const page = Number(query.page || '1');
        const perPage = Number(query.per_page || '25');

        const result = await controllers.aircallClient.getUsers({
            page: Number.isFinite(page) && page > 0 ? page : 1,
            per_page: Number.isFinite(perPage) && perPage > 0 ? perPage : 25,
        });

        if (!result.ok) {
            return reply.code(result.status || 500).send({
                error: result.error,
            });
        }

        return reply.send({
            users: result.data.users || [],
            pagination: {
                page: result.data.meta?.current_page || 1,
                per_page: result.data.meta?.per_page || 25,
                total: result.data.meta?.total || 0,
                page_count: Math.max(
                    1,
                    Math.ceil((result.data.meta?.total || 0) / (result.data.meta?.per_page || 25)),
                ),
            },
        });
    });

    fastify.put('/api/aircall/users/:userId/status', async (request, reply) => {
        const params = request.params as { userId: string };
        const body = request.body as { availability_status?: 'available' | 'custom' | 'unavailable' };

        if (!body?.availability_status) {
            return reply.code(400).send({
                error: 'availability_status is required',
            });
        }

        const result = await controllers.aircallClient.updateUser(params.userId, {
            availability_status: body.availability_status,
        });

        if (!result.ok) {
            return reply.code(result.status || 500).send({
                error: result.error,
            });
        }

        return reply.send({
            user: result.data.user || null,
        });
    });

    fastify.get('/api/hubspot/deals/:dealId/sms-options', (request, reply) => {
        return controllers.dealSmsCardController.getSmsOptions(request, reply);
    });

    fastify.post('/api/hubspot/deals/:dealId/sms/send', (request, reply) => {
        return controllers.dealSmsCardController.sendSms(request, reply);
    });

    fastify.post('/api/salesiq-hubspot-leads/new-lead', (request, reply) => {
        return controllers.salesIqNewLeadWebhookController.handle(request, reply);
    });

    await registerInstagramRoutes(fastify, controllers.instagramWebhookController);

    fastify.post('/webhook/aircall/call', (request, reply) => {
        return controllers.aircallWebhookController.handle(request, reply);
    });

    fastify.post('/webhook/aircall/deal-tags', (request, reply) => {
        return controllers.aircallDealTagsWebhookController.handle(request, reply);
    });

    fastify.post('/webhook/hubspot/deal-tags', (request, reply) => {
        return controllers.hubspotDealTagsWebhookController.handle(request, reply);
    });

    fastify.post('/webhook/hubspot', (request, reply) => {
        return controllers.hubspotWebhookController.handle(request, reply);
    });

    fastify.post('/webhook/hubspot/ebay', (request, reply) => {
        return controllers.hubspotEbayWebhookController.handle(request, reply);
    });

    fastify.get('/webhook/ebay/:accountId', (request, reply) => {
        return controllers.ebayWebhookController.verifyEndpoint(request, reply);
    });

    fastify.post('/webhook/ebay/:accountId', (request, reply) => {
        return controllers.ebayWebhookController.handle(request, reply);
    });

    fastify.get('/api/ebay/health', (request, reply) => {
        return controllers.ebayWebhookController.health(request, reply);
    });

}
