import crypto from 'node:crypto';
import type {
  MetaInstagramBusinessAccount,
  MetaInstagramUserProfile,
  MetaRequestResult,
} from './types.js';

type MetaClientConfig = {
  graphApiVersion?: string;
  appSecret?: string;
};

type MetaRequestOptions = {
  path: string;
  accessToken?: string;
  params?: Record<string, string>;
};

function redact(value: string): string {
  return value
    .replace(/access_token=[^&\s]+/g, 'access_token=[REDACTED]')
    .replace(/EA[A-Za-z0-9_-]{20,}/g, '[META_TOKEN_REDACTED]');
}

export class MetaClient {
  private readonly graphApiVersion: string;
  private readonly appSecret: string;

  constructor(config: MetaClientConfig = {}) {
    this.graphApiVersion = config.graphApiVersion || 'v25.0';
    this.appSecret = config.appSecret || process.env.META_APP_SECRET || '';
  }

  verifyWebhookSignature(rawBody: string | Buffer, signatureHeader: string | undefined): boolean {
    if (!this.appSecret) {
      return false;
    }

    if (!signatureHeader?.startsWith('sha256=')) {
      return false;
    }

    const expected = crypto
      .createHmac('sha256', this.appSecret)
      .update(rawBody)
      .digest('hex');
    const actual = signatureHeader.slice('sha256='.length);

    if (actual.length !== expected.length) {
      return false;
    }

    return crypto.timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
  }

  getInstagramUserProfile(
    senderId: string,
    pageAccessToken: string,
    fields = ['name', 'username', 'profile_pic'],
  ): Promise<MetaRequestResult<MetaInstagramUserProfile>> {
    return this.request<MetaInstagramUserProfile>({
      path: senderId,
      accessToken: pageAccessToken,
      params: {
        fields: fields.join(','),
      },
    });
  }

  getInstagramBusinessAccountProfile(
    businessInstagramId: string,
    pageAccessToken: string,
    fields = ['id', 'name', 'username'],
  ): Promise<MetaRequestResult<MetaInstagramBusinessAccount>> {
    return this.request<MetaInstagramBusinessAccount>({
      path: businessInstagramId,
      accessToken: pageAccessToken,
      params: {
        fields: fields.join(','),
      },
    });
  }

  private async request<T>({
    path,
    accessToken,
    params = {},
  }: MetaRequestOptions): Promise<MetaRequestResult<T>> {
    if (!accessToken) {
      return {
        ok: false,
        error: 'meta_access_token_missing',
      };
    }

    const url = new URL(`https://graph.facebook.com/${this.graphApiVersion}/${path.replace(/^\/+/, '')}`);

    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, value);
    }

    url.searchParams.set('access_token', accessToken);

    try {
      const response = await fetch(url);
      const text = await response.text();

      if (!response.ok) {
        return {
          ok: false,
          status: response.status,
          error: redact(text.slice(0, 1000)),
        };
      }

      return {
        ok: true,
        status: response.status,
        data: text ? JSON.parse(text) as T : {} as T,
      };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? redact(error.message) : 'Unknown Meta request error',
      };
    }
  }
}
