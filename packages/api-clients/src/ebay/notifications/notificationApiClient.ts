import axios from 'axios';
import { createRequire } from 'module';

import type {
  EbayConfig,
  EbayDestination,
  EbayDestinationPayload,
  EbayDestinationsListResponse,
  EbayEnvironment,
  EbayLogger,
  EbayRequestResult,
  EbayTokenResponse,
} from '../types.js';
import { EbayApiClientBase } from '../shared/index.js';

const require = createRequire(import.meta.url);
const EbayAuthToken = require('ebay-oauth-nodejs-client') as new (options: {
  clientId: string;
  clientSecret: string;
}) => {
  getApplicationToken(
    environment: EbayEnvironment,
    scopes?: string | string[],
  ): Promise<EbayTokenResponse>;
};

const APP_TOKEN_SCOPES = ['https://api.ebay.com/oauth/api_scope'];

function createOAuthClient(
  clientId: string,
  clientSecret: string,
): InstanceType<typeof EbayAuthToken> | null {
  if (!clientId || !clientSecret) {
    return null;
  }

  return new EbayAuthToken({
    clientId,
    clientSecret,
  });
}

type EbayNotificationApiClientOptions = {
  accessToken?: string;
  clientId?: string;
  clientSecret?: string;
  environment?: EbayEnvironment;
  logger?: EbayLogger;
  scopes?: string[];
};

export class EbayNotificationApiClient extends EbayApiClientBase {
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly scopes: string[];
  private readonly oauthClient: InstanceType<typeof EbayAuthToken> | null;
  private readonly providedAccessToken: string | null;

  private accessToken: string | null = null;
  private tokenExpiry = 0;

  constructor({
    accessToken = process.env.EBAY_APP_TOKEN ?? '',
    clientId = process.env.EBAY_CLIENT_ID ?? '',
    clientSecret = process.env.EBAY_CLIENT_SECRET ?? '',
    scopes,
    ...baseOptions
  }: EbayNotificationApiClientOptions = {}) {
    super(baseOptions);
    this.clientId = clientId.trim();
    this.clientSecret = clientSecret.trim();
    this.scopes = scopes?.length ? scopes : APP_TOKEN_SCOPES;
    this.providedAccessToken = accessToken.trim() || null;
    this.oauthClient = createOAuthClient(this.clientId, this.clientSecret);
  }

  protected async getToken(): Promise<string | null> {
    if (this.providedAccessToken) {
      return this.providedAccessToken;
    }

    if (this.accessToken && Date.now() < this.tokenExpiry) {
      return this.accessToken;
    }

    if (!this.oauthClient) {
      return null;
    }

    try {
      const tokenResponse = this.parseTokenResponse(
        await this.oauthClient.getApplicationToken(this.environment, this.scopes),
      );
      this.applyTokenResponse(tokenResponse);
      return tokenResponse.access_token;
    } catch (error) {
      this.logTokenError(error);
      return null;
    }
  }

  protected override getMissingTokenErrorMessage(): string {
    return 'Failed to acquire eBay application token';
  }

  public async getConfig(): Promise<EbayRequestResult<EbayConfig>> {
    return this.request<EbayConfig>('GET', '/commerce/notification/v1/config');
  }

  public async updateConfig(payload: EbayConfig): Promise<EbayRequestResult<void>> {
    return this.request<void>('PUT', '/commerce/notification/v1/config', payload);
  }

  public async getDestinations(
    limit = 20,
    continuationToken?: string,
  ): Promise<EbayRequestResult<EbayDestinationsListResponse>> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (continuationToken) {
      params.append('continuation_token', continuationToken);
    }

    return this.request<EbayDestinationsListResponse>(
      'GET',
      `/commerce/notification/v1/destination?${params.toString()}`,
    );
  }

  public async getDestination(destinationId: string): Promise<EbayRequestResult<EbayDestination>> {
    return this.request<EbayDestination>(
      'GET',
      `/commerce/notification/v1/destination/${encodeURIComponent(destinationId)}`,
    );
  }

  public async createDestination(payload: EbayDestinationPayload): Promise<EbayRequestResult<void>> {
    return this.request<void>('POST', '/commerce/notification/v1/destination', payload);
  }

  public async updateDestination(
    destinationId: string,
    payload: EbayDestinationPayload,
  ): Promise<EbayRequestResult<void>> {
    return this.request<void>(
      'PUT',
      `/commerce/notification/v1/destination/${encodeURIComponent(destinationId)}`,
      payload,
    );
  }

  public async deleteDestination(destinationId: string): Promise<EbayRequestResult<void>> {
    return this.request<void>(
      'DELETE',
      `/commerce/notification/v1/destination/${encodeURIComponent(destinationId)}`,
    );
  }

  private applyTokenResponse(tokenResponse: EbayTokenResponse): void {
    this.accessToken = tokenResponse.access_token;
    this.tokenExpiry = Date.now() + Math.max(tokenResponse.expires_in - 30, 0) * 1000;
  }

  private parseTokenResponse(tokenResponse: EbayTokenResponse | string): EbayTokenResponse {
    const parsedResponse =
      typeof tokenResponse === 'string'
        ? (JSON.parse(tokenResponse) as EbayTokenResponse)
        : tokenResponse;

    if (!parsedResponse?.access_token || typeof parsedResponse.expires_in !== 'number') {
      throw new Error('eBay OAuth library returned an invalid application token response');
    }

    return parsedResponse;
  }

  private logTokenError(error: unknown): void {
    if (axios.isAxiosError(error)) {
      this.logger.error({ message: error.message, status: error.response?.status, data: error.response?.data }, 'eBay token request failed');
      return;
    }

    this.logger.error({ message: error instanceof Error ? error.message : String(error) }, 'eBay token request failed');
  }
}
