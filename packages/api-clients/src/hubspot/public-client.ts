import type {
  HubSpotChannelAccountRequest,
  HubSpotChannelAccountResponse,
  HubSpotChannelAccountsListResponse,
  HubSpotChannelMessageResponse,
  HubSpotChannelResponse,
  HubSpotChannelsListResponse,
  HubSpotContactResponse,
  HubSpotContactSearchResponse,
  HubSpotCreateChannelRequest,
  HubSpotCreateContactInput,
  HubSpotInboxResponse,
  HubSpotInboxesListResponse,
  HubSpotLogger,
  HubSpotOAuthTokenResponse,
  HubSpotPublicAppConfig,
  HubSpotRequestResult,
  HubSpotSendMessageRequest,
  HubSpotUpdateChannelRequest,
} from './types.js';

type HubSpotPublicRequestOptions = {
  path: string;
  method?: string;
  params?: Record<string, string>;
  data?: unknown;
  authType: 'oauth' | 'developer';
};

const HUBSPOT_API_BASE_URL = 'https://api.hubapi.com';
const HUBSPOT_OAUTH_TOKEN_URL = 'https://api.hubapi.com/oauth/v1/token';

export class HubSpotPublicClient {
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly refreshToken: string;
  private readonly hapikey: string;
  private readonly appId: string;
  private readonly logger: HubSpotLogger;

  private accessToken: string | null = null;

  constructor(config: Partial<HubSpotPublicAppConfig> = {}, logger: HubSpotLogger = console) {
    this.clientId = (config.clientId ?? process.env.HUBSPOT_CLIENT_ID ?? '').trim();
    this.clientSecret = (config.clientSecret ?? process.env.HUBSPOT_CLIENT_SECRET ?? '').trim();
    this.refreshToken = (
      config.refreshToken ??
      process.env.HUBSPOT_PUBLIC_APP_REFRESH_TOKEN ??
      ''
    ).trim();
    this.hapikey = (config.hapikey ?? process.env.HUBSPOT_HAPIKEY ?? '').trim();
    this.appId = (config.appId ?? process.env.HUBSPOT_APP_ID ?? '').trim();
    this.logger = logger;
  }

  isOAuthConfigured(): boolean {
    return Boolean(this.clientId && this.clientSecret && this.refreshToken);
  }

  isDeveloperConfigured(): boolean {
    return Boolean(this.hapikey && this.appId);
  }

  async createChannel(input: HubSpotCreateChannelRequest): Promise<HubSpotRequestResult<HubSpotChannelResponse>> {
    return this.request<HubSpotChannelResponse>({
      path: '/conversations/v3/custom-channels',
      method: 'POST',
      data: input,
      authType: 'developer',
    });
  }

  async updateChannel(
    channelId: string,
    input: HubSpotUpdateChannelRequest,
  ): Promise<HubSpotRequestResult<HubSpotChannelResponse>> {
    return this.request<HubSpotChannelResponse>({
      path: `/conversations/v3/custom-channels/${encodeURIComponent(channelId)}`,
      method: 'PATCH',
      data: input,
      authType: 'developer',
    });
  }

  async listChannels(): Promise<HubSpotRequestResult<HubSpotChannelsListResponse>> {
    return this.request<HubSpotChannelsListResponse>({
      path: '/conversations/v3/custom-channels',
      authType: 'developer',
    });
  }

  async deleteChannel(channelId: string): Promise<HubSpotRequestResult<Record<string, never>>> {
    return this.request<Record<string, never>>({
      path: `/conversations/v3/custom-channels/${encodeURIComponent(channelId)}`,
      method: 'DELETE',
      authType: 'developer',
    });
  }

  async listInboxes(): Promise<HubSpotRequestResult<HubSpotInboxResponse[]>> {
    const result = await this.request<HubSpotInboxesListResponse>({
      path: '/conversations/v3/conversations/inboxes',
      authType: 'oauth',
    });

    if (!result.ok) {
      return result;
    }

    return {
      ok: true,
      data: Array.isArray(result.data) ? result.data : result.data.results ?? [],
      status: result.status,
    };
  }

  async getInbox(inboxId: string): Promise<HubSpotRequestResult<HubSpotInboxResponse>> {
    return this.request<HubSpotInboxResponse>({
      path: `/conversations/v3/conversations/inboxes/${encodeURIComponent(inboxId)}`,
      authType: 'oauth',
    });
  }

  async createChannelAccount(
    channelId: string,
    input: HubSpotChannelAccountRequest,
  ): Promise<HubSpotRequestResult<HubSpotChannelAccountResponse>> {
    return this.request<HubSpotChannelAccountResponse>({
      path: `/conversations/v3/custom-channels/${encodeURIComponent(channelId)}/channel-accounts`,
      method: 'POST',
      data: input,
      authType: 'oauth',
    });
  }

  async listChannelAccounts(channelId: string): Promise<HubSpotRequestResult<HubSpotChannelAccountsListResponse>> {
    return this.request<HubSpotChannelAccountsListResponse>({
      path: `/conversations/v3/custom-channels/${encodeURIComponent(channelId)}/channel-accounts`,
      authType: 'oauth',
    });
  }

  async deleteChannelAccount(
    channelId: string,
    accountId: string,
  ): Promise<HubSpotRequestResult<Record<string, never>>> {
    return this.request<Record<string, never>>({
      path: `/conversations/v3/custom-channels/${encodeURIComponent(channelId)}/channel-accounts/${encodeURIComponent(accountId)}`,
      method: 'DELETE',
      authType: 'oauth',
    });
  }

  async sendMessage(
    channelId: string,
    input: HubSpotSendMessageRequest,
  ): Promise<HubSpotRequestResult<HubSpotChannelMessageResponse>> {
    return this.request<HubSpotChannelMessageResponse>({
      path: `/conversations/v3/custom-channels/${encodeURIComponent(channelId)}/messages`,
      method: 'POST',
      data: input,
      authType: 'oauth',
    });
  }

  async searchContactByProperty(
    propertyName: string,
    value: string,
    properties: string[] = ['email', 'firstname', 'lastname', 'ebay_user_id'],
  ): Promise<HubSpotRequestResult<HubSpotContactSearchResponse>> {
    return this.request<HubSpotContactSearchResponse>({
      path: '/crm/v3/objects/contacts/search',
      method: 'POST',
      data: {
        filterGroups: [
          {
            filters: [
              {
                propertyName,
                operator: 'EQ',
                value,
              },
            ],
          },
        ],
        properties,
        limit: 1,
      },
      authType: 'oauth',
    });
  }

  async createContact(input: HubSpotCreateContactInput): Promise<HubSpotRequestResult<HubSpotContactResponse>> {
    return this.request<HubSpotContactResponse>({
      path: '/crm/v3/objects/contacts',
      method: 'POST',
      data: input,
      authType: 'oauth',
    });
  }

  async updateContact(
    contactId: string,
    properties: Record<string, string>,
  ): Promise<HubSpotRequestResult<HubSpotContactResponse>> {
    return this.request<HubSpotContactResponse>({
      path: `/crm/v3/objects/contacts/${encodeURIComponent(contactId)}`,
      method: 'PATCH',
      data: {
        properties,
      },
      authType: 'oauth',
    });
  }

  private async request<T>(options: HubSpotPublicRequestOptions): Promise<HubSpotRequestResult<T>> {
    if (options.authType === 'oauth' && !this.isOAuthConfigured()) {
      return {
        ok: false,
        error: 'HubSpot OAuth credentials are not configured',
      };
    }

    if (options.authType === 'developer' && !this.isDeveloperConfigured()) {
      return {
        ok: false,
        error: 'HubSpot developer credentials are not configured',
      };
    }

    const initialResult = await this.requestOnce<T>(options);
    if (initialResult.ok || options.authType !== 'oauth' || initialResult.status !== 401) {
      return initialResult;
    }

    const refreshResult = await this.refreshAccessToken();
    if (!refreshResult.ok) {
      return {
        ok: false,
        error: refreshResult.error,
        status: refreshResult.status,
      };
    }

    return this.requestOnce<T>(options);
  }

  private async requestOnce<T>(options: HubSpotPublicRequestOptions): Promise<HubSpotRequestResult<T>> {
    try {
      const url = new URL(`${HUBSPOT_API_BASE_URL}${options.path}`);
      const headers: Record<string, string> = {
        Accept: 'application/json',
      };

      if (options.authType === 'developer') {
        url.searchParams.set('hapikey', this.hapikey);
        url.searchParams.set('appId', this.appId);
      } else {
        const accessToken = await this.getAccessToken();
        if (!accessToken) {
          return {
            ok: false,
            error: 'Unable to obtain HubSpot OAuth access token',
          };
        }

        headers.Authorization = `Bearer ${accessToken}`;
      }

      for (const [key, value] of Object.entries(options.params ?? {})) {
        url.searchParams.set(key, value);
      }

      const method = (options.method ?? 'GET').toUpperCase();
      const response = await fetch(url, {
        method,
        headers: options.data === undefined ? headers : { ...headers, 'Content-Type': 'application/json' },
        body: options.data === undefined ? undefined : JSON.stringify(options.data),
      });
      const responseText = await response.text();
      const responseData = this.parseResponseBody<T>(responseText);

      if (!response.ok) {
        return {
          ok: false,
          error: this.extractErrorMessage(responseData, responseText),
          status: response.status,
        };
      }

      return {
        ok: true,
        data: responseData,
        status: response.status,
      };
    } catch (error) {
      return {
        ok: false,
        error: this.sanitizeErrorMessage(error instanceof Error ? error.message : 'HubSpot request failed'),
      };
    }
  }

  private async getAccessToken(): Promise<string | null> {
    if (this.accessToken) {
      return this.accessToken;
    }

    const refreshResult = await this.refreshAccessToken();
    return refreshResult.ok ? refreshResult.data.access_token : null;
  }

  private async refreshAccessToken(): Promise<HubSpotRequestResult<HubSpotOAuthTokenResponse>> {
    try {
      const response = await fetch(HUBSPOT_OAUTH_TOKEN_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          client_id: this.clientId,
          client_secret: this.clientSecret,
          refresh_token: this.refreshToken,
        }),
      });
      const responseText = await response.text();
      const responseData = this.parseResponseBody<HubSpotOAuthTokenResponse>(responseText);

      if (!response.ok) {
        const errorMessage = this.extractErrorMessage(responseData, responseText);
        this.logger.error({ status: response.status, error: errorMessage }, 'Failed to refresh HubSpot OAuth token');

        return {
          ok: false,
          error: errorMessage,
          status: response.status,
        };
      }

      this.accessToken = responseData.access_token;

      return {
        ok: true,
        data: responseData,
        status: response.status,
      };
    } catch (error) {
      const message = this.sanitizeErrorMessage(error instanceof Error ? error.message : 'HubSpot OAuth refresh failed');
      this.logger.error({ error: message }, 'Failed to refresh HubSpot OAuth token');

      return {
        ok: false,
        error: message,
      };
    }
  }

  private parseResponseBody<T>(body: string): T {
    if (!body) {
      return {} as T;
    }

    try {
      return JSON.parse(body) as T;
    } catch {
      return body as T;
    }
  }

  private extractErrorMessage(responseData: unknown, fallbackText: string): string {
    if (typeof responseData === 'string' && responseData.trim()) {
      return responseData;
    }

    if (
      responseData &&
      typeof responseData === 'object' &&
      'message' in responseData &&
      typeof responseData.message === 'string'
    ) {
      return responseData.message;
    }

    return fallbackText || 'HubSpot request failed';
  }

  private sanitizeErrorMessage(message: string): string {
    const trimmed = message.trim();

    if (!trimmed) {
      return 'HubSpot request failed';
    }

    if (/^request to https?:\/\/\S+ failed, reason:/i.test(trimmed)) {
      return 'Connection error.';
    }

    return trimmed.replace(/https?:\/\/\S+/gi, '[redacted-url]');
  }
}
