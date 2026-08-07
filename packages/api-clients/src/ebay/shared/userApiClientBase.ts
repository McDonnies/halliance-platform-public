import { createRequire } from 'module';

import type {
  EbayEnvironment,
  EbayLogger,
  EbayRequestResult,
  EbayTokenResponse,
} from '../types.js';
import { EbayApiClientBase } from './apiClientBase.js';

const require = createRequire(import.meta.url);
const EbayAuthToken = require('ebay-oauth-nodejs-client') as new (options: {
  clientId: string;
  clientSecret: string;
  redirectUri?: string;
}) => {
  getAccessToken(
    environment: EbayEnvironment,
    refreshToken: string,
    scopes: string | string[],
  ): Promise<EbayTokenResponse>;
};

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

type EbayUserApiClientBaseOptions = {
  accessToken?: string;
  clientId?: string;
  clientSecret?: string;
  environment?: EbayEnvironment;
  logger?: EbayLogger;
  refreshToken?: string;
  scopes: string[];
};

export abstract class EbayUserApiClientBase extends EbayApiClientBase {
  protected readonly scopes: string[];

  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly oauthClient: InstanceType<typeof EbayAuthToken> | null;

  private accessToken: string | null;
  private refreshToken: string | null;
  private tokenExpiry = 0;

  protected constructor({
    accessToken,
    clientId = process.env.EBAY_CLIENT_ID ?? '',
    clientSecret = process.env.EBAY_CLIENT_SECRET ?? '',
    refreshToken = process.env.EBAY_USER_REFRESH_TOKEN ?? '',
    scopes,
    ...baseOptions
  }: EbayUserApiClientBaseOptions) {
    super(baseOptions);
    this.clientId = clientId.trim();
    this.clientSecret = clientSecret.trim();
    this.scopes = scopes;
    this.accessToken = accessToken?.trim() || null;
    this.refreshToken = refreshToken.trim() || null;
    this.oauthClient = createOAuthClient(this.clientId, this.clientSecret);
  }

  protected async refreshAccessToken(): Promise<EbayRequestResult<EbayTokenResponse>> {
    if (!this.oauthClient) {
      return { ok: false, error: 'EBAY_CLIENT_ID or EBAY_CLIENT_SECRET is not configured' };
    }

    if (!this.refreshToken) {
      return { ok: false, error: 'EBAY_USER_REFRESH_TOKEN is not configured' };
    }

    try {
      const tokenResponse = this.parseTokenResponse(
        await this.oauthClient.getAccessToken(this.environment, this.refreshToken, this.scopes),
      );
      this.applyTokenResponse(tokenResponse);
      return { ok: true, data: tokenResponse, status: 200 };
    } catch (error) {
      return this.handleRequestError(error);
    }
  }

  protected override async getToken(): Promise<string | null> {
    if (this.accessToken && (this.tokenExpiry === 0 || Date.now() < this.tokenExpiry)) {
      return this.accessToken;
    }

    if (!this.refreshToken) {
      return this.accessToken;
    }

    const tokenResult = await this.refreshAccessToken();
    return tokenResult.ok ? tokenResult.data.access_token : null;
  }

  protected override getMissingTokenErrorMessage(): string {
    return 'Failed to acquire eBay user token';
  }

  protected override async retryUnauthorizedRequest(): Promise<boolean> {
    if (!this.refreshToken) {
      return false;
    }

    const refreshResult = await this.refreshAccessToken();
    return refreshResult.ok;
  }

  private applyTokenResponse(tokenResponse: EbayTokenResponse): void {
    this.accessToken = tokenResponse.access_token;
    this.tokenExpiry = Date.now() + Math.max(tokenResponse.expires_in - 30, 0) * 1000;

    if (tokenResponse.refresh_token) {
      this.refreshToken = tokenResponse.refresh_token;
    }
  }

  private parseTokenResponse(tokenResponse: EbayTokenResponse | string): EbayTokenResponse {
    const parsedResponse =
      typeof tokenResponse === 'string'
        ? (JSON.parse(tokenResponse) as EbayTokenResponse)
        : tokenResponse;

    if (!parsedResponse?.access_token || typeof parsedResponse.expires_in !== 'number') {
      throw new Error('eBay OAuth library returned an invalid user token response');
    }

    return parsedResponse;
  }
}
