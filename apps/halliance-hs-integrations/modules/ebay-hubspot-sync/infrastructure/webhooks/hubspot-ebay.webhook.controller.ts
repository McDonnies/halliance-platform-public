import { FastifyReply, FastifyRequest } from 'fastify';
import { getErrorContext, logger } from '@config/logger';
import { SendHubSpotMessageToEbayUseCase } from '../../application/use-cases/send-hubspot-message-to-ebay.use-case';
import type { HubSpotEbayOutgoingMessageWebhookPayload } from '../../application/use-cases/hubspot-ebay-webhook.types';
import { HubSpotWebhookSignatureError, verifyHubSpotRequestSignature } from './hubspot-ebay.webhook.signature';

export class HubSpotEbayWebhookController {
  constructor(private readonly useCase: SendHubSpotMessageToEbayUseCase) {
  }

  async handle(request: FastifyRequest, reply: FastifyReply) {
    try {
      verifyHubSpotRequestSignature(request, process.env.HUBSPOT_CLIENT_SECRET ?? '');
      await this.process(request.body as HubSpotEbayOutgoingMessageWebhookPayload, request);
      return reply.status(200).send({ success: true });
    } catch (error) {
      if (error instanceof HubSpotWebhookSignatureError) {
        logger.warn(getErrorContext(error), 'Rejected HubSpot eBay webhook with invalid signature');
        return reply.status(401).send({
          success: false,
          message: 'Invalid HubSpot webhook signature',
        });
      }

      logger.error(getErrorContext(error), 'Failed to process HubSpot eBay webhook');
      return reply.status(500).send({
        success: false,
        message: 'Webhook processing failed',
      });
    }
  }

  protected async process(payload: HubSpotEbayOutgoingMessageWebhookPayload, _request?: FastifyRequest): Promise<void> {
    await this.useCase.execute(payload);
  }
}
