import type {
  EbayEnvironment,
  EbayLogger,
  EbayRequestResult,
  EbaySubscription,
  EbaySubscriptionFilter,
  EbaySubscriptionFilterPayload,
  EbaySubscriptionPayload,
  EbaySubscriptionsListResponse,
  EbayTopic,
  EbayTopicsListResponse,
} from '../types.js';
import { EbayUserApiClientBase } from '../shared/index.js';

const USER_NOTIFICATION_SCOPES = [
  'https://api.ebay.com/oauth/api_scope',
  'https://api.ebay.com/oauth/api_scope/commerce.notification.subscription',
];

type EbayUserNotificationApiClientOptions = {
  accessToken?: string;
  clientId?: string;
  clientSecret?: string;
  environment?: EbayEnvironment;
  logger?: EbayLogger;
  redirectUri?: string;
  refreshToken?: string;
  scopes?: string[];
};

export class EbayUserNotificationApiClient extends EbayUserApiClientBase {
  constructor(options: EbayUserNotificationApiClientOptions = {}) {
    super({
      ...options,
      scopes: options.scopes?.length ? options.scopes : USER_NOTIFICATION_SCOPES,
    });
  }

  public async getTopics(
    limit = 20,
    continuationToken?: string,
  ): Promise<EbayRequestResult<EbayTopicsListResponse>> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (continuationToken) {
      params.append('continuation_token', continuationToken);
    }

    return this.request<EbayTopicsListResponse>('GET', `/commerce/notification/v1/topic?${params.toString()}`);
  }

  public async getTopic(topicId: string): Promise<EbayRequestResult<EbayTopic>> {
    return this.request<EbayTopic>('GET', `/commerce/notification/v1/topic/${encodeURIComponent(topicId)}`);
  }

  public async getSubscriptions(
    limit = 20,
    continuationToken?: string,
  ): Promise<EbayRequestResult<EbaySubscriptionsListResponse>> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (continuationToken) {
      params.append('continuation_token', continuationToken);
    }

    return this.request<EbaySubscriptionsListResponse>(
      'GET',
      `/commerce/notification/v1/subscription?${params.toString()}`,
    );
  }

  public async getSubscription(subscriptionId: string): Promise<EbayRequestResult<EbaySubscription>> {
    return this.request<EbaySubscription>(
      'GET',
      `/commerce/notification/v1/subscription/${encodeURIComponent(subscriptionId)}`,
    );
  }

  public async createSubscription(payload: EbaySubscriptionPayload): Promise<EbayRequestResult<void>> {
    return this.request<void>('POST', '/commerce/notification/v1/subscription', payload);
  }

  public async updateSubscription(
    subscriptionId: string,
    payload: EbaySubscriptionPayload,
  ): Promise<EbayRequestResult<void>> {
    return this.request<void>(
      'PUT',
      `/commerce/notification/v1/subscription/${encodeURIComponent(subscriptionId)}`,
      payload,
    );
  }

  public async deleteSubscription(subscriptionId: string): Promise<EbayRequestResult<void>> {
    return this.request<void>(
      'DELETE',
      `/commerce/notification/v1/subscription/${encodeURIComponent(subscriptionId)}`,
    );
  }

  public async testSubscription(subscriptionId: string): Promise<EbayRequestResult<void>> {
    return this.request<void>(
      'POST',
      `/commerce/notification/v1/subscription/${encodeURIComponent(subscriptionId)}/test`,
      {},
    );
  }

  public async getSubscriptionFilter(
    subscriptionId: string,
    filterId: string,
  ): Promise<EbayRequestResult<EbaySubscriptionFilter>> {
    return this.request<EbaySubscriptionFilter>(
      'GET',
      `/commerce/notification/v1/subscription/${encodeURIComponent(subscriptionId)}/filter/${encodeURIComponent(filterId)}`,
    );
  }

  public async createSubscriptionFilter(
    subscriptionId: string,
    payload: EbaySubscriptionFilterPayload,
  ): Promise<EbayRequestResult<void>> {
    return this.request<void>(
      'POST',
      `/commerce/notification/v1/subscription/${encodeURIComponent(subscriptionId)}/filter`,
      payload,
    );
  }

  public async deleteSubscriptionFilter(subscriptionId: string, filterId: string): Promise<EbayRequestResult<void>> {
    return this.request<void>(
      'DELETE',
      `/commerce/notification/v1/subscription/${encodeURIComponent(subscriptionId)}/filter/${encodeURIComponent(filterId)}`,
    );
  }

}
