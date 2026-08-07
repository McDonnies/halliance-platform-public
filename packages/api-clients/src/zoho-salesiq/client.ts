import type {
  ZohoSalesIqConversationDetailsResponse,
  ZohoSalesIqConversationListResponse,
  ZohoSalesIqConversationMessagesResponse,
  ZohoSalesIqLogger,
  ZohoSalesIqRequestResult,
  ZohoSalesIqTokenResponse,
} from './types.js';

type ZohoSalesIqClientConfig = {
  accessToken?: string;
  refreshToken?: string;
  clientId?: string;
  clientSecret?: string;
};

type ZohoSalesIqRequestOptions = {
  path: string;
  method?: string;
  query?: Record<string, string | number | boolean | null | undefined>;
};

const ZOHO_SALESIQ_API_BASE_URL = 'https://salesiq.zoho.com/api/v2';
const ZOHO_ACCOUNTS_TOKEN_URL = 'https://accounts.zoho.com/oauth/v2/token';

export class ZohoSalesIqClient {
  private readonly screenName: string;
  private readonly refreshToken: string;
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly logger: ZohoSalesIqLogger;

  private accessToken: string | null;
  private refreshPromise: Promise<ZohoSalesIqRequestResult<ZohoSalesIqTokenResponse>> | null = null;

  constructor(
    screenName: string,
    config: ZohoSalesIqClientConfig = {},
    logger: ZohoSalesIqLogger = console,
  ) {
    this.screenName = screenName.trim();
    this.accessToken = config.accessToken?.trim() || null;
    this.refreshToken = (config.refreshToken ?? process.env.ZOHO_SALESIQ_REFRESH_TOKEN ?? '').trim();
    this.clientId = (config.clientId ?? process.env.ZOHO_SALESIQ_CLIENT_ID ?? '').trim();
    this.clientSecret = (config.clientSecret ?? process.env.ZOHO_SALESIQ_CLIENT_SECRET ?? '').trim();
    this.logger = logger;

    if (!this.accessToken && this.canRefreshAccessToken()) {
      void this.refreshAccessToken();
    }
  }

  isConfigured(): boolean {
    return this.screenName.length > 0 && this.canRefreshAccessToken();
  }

  async getConversationMessages(
    conversationId: string,
    query: Record<string, string | number | boolean | null | undefined> = {},
  ): Promise<ZohoSalesIqRequestResult<ZohoSalesIqConversationMessagesResponse>> {
    return this.request<ZohoSalesIqConversationMessagesResponse>({
      path: `/${encodeURIComponent(this.screenName)}/conversations/${encodeURIComponent(conversationId)}/messages`,
      query,
    });
  }

  async listConversations(
    query: Record<string, string | number | boolean | null | undefined> = {},
  ): Promise<ZohoSalesIqRequestResult<ZohoSalesIqConversationListResponse>> {
    return this.request<ZohoSalesIqConversationListResponse>({
      path: `/${encodeURIComponent(this.screenName)}/conversations`,
      query,
    });
  }

  async getConversationDetails(
    conversationId: string,
  ): Promise<ZohoSalesIqRequestResult<ZohoSalesIqConversationDetailsResponse>> {
    return this.request<ZohoSalesIqConversationDetailsResponse>({
      path: `/${encodeURIComponent(this.screenName)}/conversations/${encodeURIComponent(conversationId)}`,
    });
  }

  private async request<T>(options: ZohoSalesIqRequestOptions): Promise<ZohoSalesIqRequestResult<T>> {
    if (!this.screenName) {
      return {
        ok: false,
        error: 'Zoho SalesIQ screen name is not configured',
      };
    }

    const accessToken = await this.getAccessToken();
    if (!accessToken) {
      return {
        ok: false,
        error: 'ZOHO_SALESIQ_REFRESH_TOKEN, ZOHO_SALESIQ_CLIENT_ID, or ZOHO_SALESIQ_CLIENT_SECRET is not configured',
      };
    }

    const initialResult = await this.requestOnce<T>(options, accessToken);
    if (initialResult.ok || initialResult.status !== 400) {
      return initialResult;
    }

    this.logger.info(
      { path: options.path, status: initialResult.status },
      'Zoho SalesIQ request returned invalid token response, starting token refresh',
    );

    const refreshResult = await this.refreshAccessToken();
    if (!refreshResult.ok) {
      return {
        ok: false,
        error: refreshResult.error,
        status: refreshResult.status,
      };
    }

    if (!this.accessToken) {
      return {
        ok: false,
        error: 'Zoho OAuth refresh response did not contain access_token',
      };
    }

    return this.requestOnce<T>(options, this.accessToken);
  }

  private async requestOnce<T>(
    options: ZohoSalesIqRequestOptions,
    accessToken: string,
  ): Promise<ZohoSalesIqRequestResult<T>> {
    try {
      const url = new URL(`${ZOHO_SALESIQ_API_BASE_URL}${options.path}`);
      for (const [key, value] of Object.entries(options.query ?? {})) {
        if (value === null || value === undefined) {
          continue;
        }

        url.searchParams.set(key, String(value));
      }

      const method = (options.method ?? 'GET').toUpperCase();
      const response = await fetch(url, {
        method,
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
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
      const message = this.sanitizeErrorMessage(
        error instanceof Error ? error.message : 'Zoho SalesIQ request failed',
      );

      this.logger.error({ error: message, path: options.path }, 'Zoho SalesIQ request failed');

      return {
        ok: false,
        error: message,
      };
    }
  }

  private async refreshAccessToken(): Promise<ZohoSalesIqRequestResult<ZohoSalesIqTokenResponse>> {
    if (this.refreshPromise) {
      return this.refreshPromise;
    }

    this.refreshPromise = this.performRefreshAccessToken();

    try {
      return await this.refreshPromise;
    } finally {
      this.refreshPromise = null;
    }
  }

  private async getAccessToken(): Promise<string | null> {
    if (this.accessToken) {
      return this.accessToken;
    }

    const refreshResult = await this.refreshAccessToken();
    return refreshResult.ok ? this.accessToken : null;
  }

  private canRefreshAccessToken(): boolean {
    return Boolean(this.refreshToken && this.clientId && this.clientSecret);
  }

  private async performRefreshAccessToken(): Promise<ZohoSalesIqRequestResult<ZohoSalesIqTokenResponse>> {
    if (!this.canRefreshAccessToken()) {
      return {
        ok: false,
        error: 'ZOHO_SALESIQ_REFRESH_TOKEN, ZOHO_SALESIQ_CLIENT_ID, or ZOHO_SALESIQ_CLIENT_SECRET is not configured',
      };
    }

    try {
      this.logger.info('Starting Zoho SalesIQ token refresh');

      const url = new URL(ZOHO_ACCOUNTS_TOKEN_URL);
      url.searchParams.set('refresh_token', this.refreshToken);
      url.searchParams.set('client_id', this.clientId);
      url.searchParams.set('client_secret', this.clientSecret);
      url.searchParams.set('grant_type', 'refresh_token');

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
        },
      });
      const responseText = await response.text();
      const responseData = this.parseResponseBody<ZohoSalesIqTokenResponse>(responseText);

      if (!response.ok) {
        const errorMessage = this.extractErrorMessage(responseData, responseText);
        this.logger.info(
          { status: response.status, error: errorMessage },
          'Zoho SalesIQ token refresh failed',
        );
        this.logger.error({ error: errorMessage, status: response.status }, 'Failed to refresh Zoho SalesIQ token');

        return {
          ok: false,
          error: errorMessage,
          status: response.status,
        };
      }

      if (!responseData.access_token?.trim()) {
        this.logger.info(
          { status: response.status },
          'Zoho SalesIQ token refresh failed: missing access token',
        );
        this.logger.error('Failed to refresh Zoho SalesIQ token: missing access_token in response');

        return {
          ok: false,
          error: 'Zoho OAuth refresh response did not contain access_token',
          status: response.status,
        };
      }

      this.accessToken = responseData.access_token.trim();
      this.logger.info(
        { status: response.status, expiresIn: responseData.expires_in },
        'Zoho SalesIQ token refresh succeeded',
      );

      return {
        ok: true,
        data: responseData,
        status: response.status,
      };
    } catch (error) {
      const message = this.sanitizeErrorMessage(
        error instanceof Error ? error.message : 'Zoho SalesIQ OAuth refresh failed',
      );
      this.logger.error({ error: message }, 'Failed to refresh Zoho SalesIQ token');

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

    if (
      responseData &&
      typeof responseData === 'object' &&
      'error' in responseData &&
      responseData.error &&
      typeof responseData.error === 'object' &&
      'message' in responseData.error &&
      typeof responseData.error.message === 'string'
    ) {
      return responseData.error.message;
    }

    if (
      responseData &&
      typeof responseData === 'object' &&
      'error' in responseData &&
      typeof responseData.error === 'string'
    ) {
      return responseData.error;
    }

    return fallbackText || 'Zoho SalesIQ request failed';
  }

  private sanitizeErrorMessage(message: string): string {
    const trimmed = message.trim();

    if (!trimmed) {
      return 'Zoho SalesIQ request failed';
    }

    if (/^request to https?:\/\/\S+ failed, reason:/i.test(trimmed)) {
      return 'Connection error.';
    }

    return trimmed.replace(/https?:\/\/\S+/gi, '[redacted-url]');
  }
}
