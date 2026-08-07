import { FastifyReply, FastifyRequest } from 'fastify';
import { getErrorContext, logger } from '@config/logger';
import { ProcessEbayWebhookUseCase } from '../../application/use-cases/process-ebay-webhook.use-case';
import { type EbayWebhookContext, type EbayWebhookPayload } from '../../application/use-cases/ebay-webhook.types';
import { type EbayWebhookConfig } from './ebay.webhook.config';
import { EbayAccountRegistry } from '@shared/infrastructure/ebay/ebay-account-registry';

const EventNotificationSDK = require('event-notification-nodejs-sdk') as {
  validateEndpoint(challengeCode: string, config: { endpoint: string; verificationToken: string }): string;
};

const EbaySignatureValidator = require('event-notification-nodejs-sdk/lib/validator') as {
  validateSignature(message: unknown, signatureHeader: string, config: EbayWebhookConfig['verification']): Promise<boolean>;
};

class EbayWebhookSignatureError extends Error {
  constructor(message: string = 'eBay webhook signature validation failed') {
    super(message);
    this.name = 'EbayWebhookSignatureError';
  }
}

export class EbayWebhookController {
  constructor(
    private readonly config: EbayWebhookConfig,
    private readonly processEbayWebhookUseCase: ProcessEbayWebhookUseCase,
  ) {}

  private hasRequiredVerificationConfig(): boolean {
    return Boolean(this.config.endpoint && this.config.verificationToken);
  }

  private hasRequiredSignatureConfig(): boolean {
    const verification = this.config.verification;
    return Boolean(
      verification.baseUrl &&
      verification.clientId &&
      verification.clientSecret,
    );
  }

  private getTopic(request: FastifyRequest): string | undefined {
    const topicHeader = request.headers['x-ebay-c-topic'] ?? request.headers['x-ebay-topic'];
    return Array.isArray(topicHeader) ? topicHeader[0] : topicHeader;
  }

  private getSignature(request: FastifyRequest): string | undefined {
    const signatureHeader = request.headers['x-ebay-signature'];
    return Array.isArray(signatureHeader) ? signatureHeader[0] : signatureHeader;
  }

  private getAccountId(request: FastifyRequest): string | null {
    const params = request.params as { accountId?: string } | undefined;
    const accountId = params?.accountId?.trim();
    return accountId || null;
  }

  private async verifySignature(request: FastifyRequest): Promise<void> {
    const signature = this.getSignature(request)?.trim();
    const payload = (request.body ?? {}) as EbayWebhookPayload;

    if (!signature) {
      throw new EbayWebhookSignatureError('Missing x-ebay-signature header');
    }

    if (!this.hasRequiredSignatureConfig()) {
      logger.error(
        {
          hasBaseUrl: Boolean(this.config.verification.baseUrl),
          hasClientId: Boolean(this.config.verification.clientId),
          hasClientSecret: Boolean(this.config.verification.clientSecret),
        },
        'eBay webhook signature config is incomplete',
      );
      throw new Error('eBay webhook signature config is incomplete');
    }

    const isValid = await EbaySignatureValidator.validateSignature(
      request.body,
      signature,
      this.config.verification,
    );

    if (!isValid) {
      logger.warn(
        {
          topic: payload.metadata?.topic?.trim(),
          notificationId: payload.notification?.notificationId,
        },
        'eBay webhook signature validation failed',
      );
      throw new EbayWebhookSignatureError();
    }
  }

  public async health(_request: FastifyRequest, reply: FastifyReply) {
    return reply.status(200).send({ status: 'ok', service: 'ebay-hubspot-sync' });
  }

  public async verifyEndpoint(request: FastifyRequest, reply: FastifyReply) {
    const query = request.query as { challenge_code?: string };
    const challengeCode = query.challenge_code?.trim();
    const accountId = this.getAccountId(request);

    logger.info(
      {
        method: request.method,
        url: request.url,
        headers: request.headers,
        rawHeaders: request.raw.rawHeaders,
        query: request.query,
        params: request.params,
        hasChallengeCode: Boolean(challengeCode),
        accountId,
      },
      'Received eBay verification challenge',
    );

    if (!challengeCode) {
      return reply.status(400).send({ error: 'challenge_code missing' });
    }

    if (!this.hasRequiredVerificationConfig()) {
      logger.error(
        {
          hasEndpoint: Boolean(this.config.endpoint),
          hasVerificationToken: Boolean(this.config.verificationToken),
        },
        'eBay webhook verification config is incomplete',
      );

      return reply.status(500).send({ error: 'Server configuration error' });
    }

    try {
      const challengeResponse = EventNotificationSDK.validateEndpoint(challengeCode, {
        endpoint: EbayAccountRegistry.buildWebhookEndpoint(this.config.endpoint, accountId),
        verificationToken: this.config.verificationToken,
      });

      logger.info('Responding to eBay verification challenge');
      return reply.status(200).send({ challengeResponse });
    } catch (error) {
      logger.error(getErrorContext(error), 'eBay endpoint validation failed');
      return reply.status(500).send({ error: 'Endpoint validation failed' });
    }
  }

  public async handle(request: FastifyRequest, reply: FastifyReply) {
    try {
      logger.info(
        {
          method: request.method,
          url: request.url,
          headers: request.headers,
          rawHeaders: request.raw.rawHeaders,
          query: request.query,
          params: request.params,
          body: request.body,
          accountId: this.getAccountId(request),
        },
        'Received eBay webhook request',
      );

      await this.verifySignature(request);

      const payload = (request.body ?? {}) as EbayWebhookPayload;
      const context: EbayWebhookContext = {
        accountId: this.getAccountId(request),
      };
      const headerTopic = this.getTopic(request)?.trim();
      const bodyTopic = payload.metadata?.topic?.trim();

      if (headerTopic && bodyTopic && headerTopic !== bodyTopic) {
        logger.warn({ headerTopic, bodyTopic }, 'eBay webhook topic header does not match payload metadata');
      }

      await this.processEbayWebhookUseCase.execute(payload, context);

      return reply.status(204).send();
    } catch (error) {
      if (error instanceof EbayWebhookSignatureError) {
        logger.warn(getErrorContext(error), 'Rejected eBay webhook with invalid signature');
        return reply.status(412).send();
      }

      logger.error(getErrorContext(error), 'Failed to process eBay webhook');
      return reply.status(500).send({ error: 'Webhook processing failed' });
    }
  }
}
