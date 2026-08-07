import { FastifyReply, FastifyRequest } from 'fastify';
import { MetaClient } from '@halliance/api-clients';
import { logger } from '@config/logger';
import {
  NormalizeMetaWebhookUseCase,
  type MetaWebhookPayload,
} from '../../application/use-cases/instagram-webhook-events';
import { SyncInstagramEventToHubSpotUseCase } from '../../application/use-cases/sync-instagram-event-to-hubspot.use-case';
import { InstagramWebhookSampleStore } from '../storage/instagram-webhook-sample.store';
import { InstagramBusinessWebhookConfig, InstagramWebhookConfigRegistry } from './instagram.webhook.config';

type VerifyQuery = {
  'hub.mode'?: string;
  'hub.verify_token'?: string;
  'hub.challenge'?: string;
};

type RouteParams = {
  businessKey?: string;
};

export class InstagramWebhookController {
  constructor(
    private readonly configRegistry: InstagramWebhookConfigRegistry,
    private readonly metaClient: MetaClient,
    private readonly normalizeMetaWebhookUseCase: NormalizeMetaWebhookUseCase,
    private readonly syncInstagramEventToHubSpotUseCase: SyncInstagramEventToHubSpotUseCase,
    private readonly sampleStore: InstagramWebhookSampleStore,
  ) {}

  verifyEndpoint(request: FastifyRequest, reply: FastifyReply) {
    const params = request.params as RouteParams;
    const query = request.query as VerifyQuery;
    const businessKey = params.businessKey || 'default';
    const config = this.configRegistry.getBusinessConfig(businessKey);

    if (
      config?.verifyToken &&
      query['hub.mode'] === 'subscribe' &&
      query['hub.verify_token'] === config.verifyToken &&
      query['hub.challenge']
    ) {
      return reply.type('text/plain').send(query['hub.challenge']);
    }

    return reply.code(403).send({ error: 'Invalid verify token' });
  }

  async handle(request: FastifyRequest, reply: FastifyReply) {
    const params = request.params as RouteParams;
    const businessKey = params.businessKey || 'default';
    const config = this.configRegistry.getBusinessConfig(businessKey);

    if (!config) {
      return reply.code(404).send({ error: 'Unknown Instagram business' });
    }

    const rawBody = this.readRawBody(request);
    const signature = request.headers['x-hub-signature-256'];
    const signatureHeader = Array.isArray(signature) ? signature[0] : signature;
    const shouldVerifySignature = (process.env.VERIFY_META_SIGNATURE || '').trim().toLowerCase() === 'true';

    if (shouldVerifySignature && !rawBody) {
      return reply.code(500).send({ error: 'Meta webhook raw body unavailable for signature verification' });
    }

    if (shouldVerifySignature && !this.metaClient.verifyWebhookSignature(rawBody, signatureHeader)) {
      return reply.code(403).send({ error: 'Invalid Meta webhook signature' });
    }

    const payload = typeof request.body === 'string'
      ? JSON.parse(request.body) as MetaWebhookPayload
      : request.body as MetaWebhookPayload;
    const events = this.normalizeMetaWebhookUseCase.execute(payload);
    const hubspotCandidateEvents = events.filter((event) => this.shouldSyncToHubSpot(event.eventType, config));
    const ignoredEvents = events.filter((event) => !this.shouldSyncToHubSpot(event.eventType, config));

    if (this.shouldCaptureRawPayload(config) && events.some((event) => this.isInstagramMessagingEvent(event.eventType))) {
      await this.sampleStore.append({
        capturedAt: new Date().toISOString(),
        businessKey,
        sourceObject: payload.object,
        eventTypes: events.map((event) => event.eventType),
        payload,
      });

      logger.info(
        {
          businessKey,
          samplesFile: this.sampleStore.getPath(),
        },
        'Captured raw Instagram webhook payload for analysis',
      );
    }

    logger.info(
      {
        businessKey,
        sourceObject: payload.object,
        eventCount: events.length,
        eventTypes: events.map((event) => event.eventType),
        hubspotCandidateCount: hubspotCandidateEvents.length,
        ignoredEventTypes: ignoredEvents.map((event) => event.eventType),
      },
      'Received Instagram webhook',
    );

    const syncResults = [];

    for (const event of hubspotCandidateEvents) {
      const result = await this.syncInstagramEventToHubSpotUseCase.execute(event, config);
      syncResults.push(result);
    }

    if (syncResults.length > 0) {
      logger.info(
        {
          businessKey,
          syncResults,
        },
        'Synced Instagram webhook events to HubSpot',
      );
    }

    return reply.send({
      ok: true,
      received: events.length,
      hubspotCandidateEvents,
      ignoredEvents,
      syncResults,
    });
  }

  async listSamples(request: FastifyRequest, reply: FastifyReply) {
    const authError = this.validateSamplesReadAccess(request);

    if (authError) {
      return reply.code(403).send({ error: authError });
    }

    const samples = await this.sampleStore.list();

    return reply.send({
      count: samples.length,
      samples,
    });
  }

  private shouldSyncToHubSpot(eventType: string, config: InstagramBusinessWebhookConfig): boolean {
    if (eventType === 'instagram_message_incoming') {
      return true;
    }

    if (eventType === 'instagram_comment') {
      return config.syncCommentsToHubSpot === true;
    }

    return false;
  }

  private shouldCaptureRawPayload(config: InstagramBusinessWebhookConfig): boolean {
    if (config.captureRawPayloads) {
      return true;
    }

    if (!config.captureRawPayloadsUntil) {
      return false;
    }

    const until = Date.parse(config.captureRawPayloadsUntil);

    return Number.isFinite(until) && Date.now() <= until;
  }

  private isInstagramMessagingEvent(eventType: string): boolean {
    return [
      'instagram_message_incoming',
      'instagram_message_echo',
      'message_read',
      'message_delivery',
      'message_reaction',
      'messaging_event',
    ].includes(eventType);
  }

  private validateSamplesReadAccess(request: FastifyRequest): string | null {
    const expectedToken = (process.env.META_INSTAGRAM_WEBHOOK_SAMPLES_READ_TOKEN || '').trim();

    if (!expectedToken) {
      return null;
    }

    const headerToken = request.headers['x-debug-token'];
    const authorization = request.headers.authorization;
    const token = Array.isArray(headerToken) ? headerToken[0] : headerToken;
    const bearerToken = authorization?.startsWith('Bearer ') ? authorization.slice('Bearer '.length).trim() : '';

    if (token === expectedToken || bearerToken === expectedToken) {
      return null;
    }

    return 'Invalid samples read token';
  }

  private readRawBody(request: FastifyRequest): string {
    const forwardedRawBody = request.headers['x-halliance-raw-body-base64'];
    const rawBodyBase64 = Array.isArray(forwardedRawBody) ? forwardedRawBody[0] : forwardedRawBody;

    if (rawBodyBase64) {
      return Buffer.from(rawBodyBase64, 'base64').toString('utf8');
    }

    return typeof request.body === 'string' ? request.body : '';
  }
}
