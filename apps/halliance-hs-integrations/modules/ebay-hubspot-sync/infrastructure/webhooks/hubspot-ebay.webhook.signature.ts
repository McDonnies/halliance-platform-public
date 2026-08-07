import crypto from 'crypto';
import { FastifyRequest } from 'fastify';

const MAX_ALLOWED_TIMESTAMP_AGE_MS = 5 * 60 * 1000;

function getRequestBody(request: FastifyRequest): string {
  if (request.body == null) {
    return '';
  }

  if (typeof request.body === 'string') {
    return request.body;
  }

  return JSON.stringify(request.body);
}

function secureCompare(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);

  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

export class HubSpotWebhookSignatureError extends Error {
  constructor(message: string = 'HubSpot webhook signature validation failed') {
    super(message);
    this.name = 'HubSpotWebhookSignatureError';
  }
}

export function verifyHubSpotRequestSignature(request: FastifyRequest, clientSecret: string): void {
  const normalizedSecret = clientSecret.trim();
  if (!normalizedSecret) {
    throw new Error('HUBSPOT_CLIENT_SECRET is not configured');
  }

  const webhookUrl = (process.env.HUBSPOT_EBAY_WEBHOOK_URL ?? '').trim();
  if (!webhookUrl) {
    throw new Error('HUBSPOT_EBAY_WEBHOOK_URL is not configured');
  }

  const signatureV3Header = request.headers['x-hubspot-signature-v3'];
  const signatureV3 = (Array.isArray(signatureV3Header) ? signatureV3Header[0] : signatureV3Header)?.trim();
  const timestampHeader = request.headers['x-hubspot-request-timestamp'];
  const timestamp = (Array.isArray(timestampHeader) ? timestampHeader[0] : timestampHeader)?.trim();

  if (signatureV3 && timestamp) {
    const timestampNumber = Number(timestamp);
    if (!Number.isFinite(timestampNumber)) {
      throw new HubSpotWebhookSignatureError('Invalid X-HubSpot-Request-Timestamp header');
    }

    if (Math.abs(Date.now() - timestampNumber) > MAX_ALLOWED_TIMESTAMP_AGE_MS) {
      throw new HubSpotWebhookSignatureError('Expired HubSpot webhook timestamp');
    }

    const requestBody = getRequestBody(request);
    const expectedSignature = crypto
      .createHmac('sha256', normalizedSecret)
      .update(`${request.method.toUpperCase()}${webhookUrl}${requestBody}${timestamp}`, 'utf8')
      .digest('base64');

    if (!secureCompare(expectedSignature, signatureV3)) {
      throw new HubSpotWebhookSignatureError();
    }

    return;
  }

  throw new HubSpotWebhookSignatureError('Missing HubSpot v3 signature headers');
}
