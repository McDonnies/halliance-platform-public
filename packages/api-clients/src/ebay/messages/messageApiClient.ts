import type {
  EbayEnvironment,
  EbayMessageConversationResponse,
  EbayLogger,
  EbayMessageConversationType,
  EbayMessageConversationsListResponse,
  EbayRequestResult,
  EbaySendMessageRequest,
  EbaySendMessageResponse,
} from '../types.js';
import { EbayUserApiClientBase } from '../shared/index.js';

const COMMERCE_MESSAGE_SCOPE = 'https://api.ebay.com/oauth/api_scope/commerce.message';

type EbayMessageApiClientOptions = {
  accessToken?: string;
  clientId?: string;
  clientSecret?: string;
  environment?: EbayEnvironment;
  logger?: EbayLogger;
  refreshToken?: string;
  scopes?: string[];
};

type GetConversationsInput = {
  conversationType: EbayMessageConversationType;
  limit?: number;
  offset?: number;
  otherPartyUsername?: string;
};

export class EbayMessageApiClient extends EbayUserApiClientBase {
  constructor(options: EbayMessageApiClientOptions = {}) {
    super({
      ...options,
      scopes: options.scopes?.length ? options.scopes : [COMMERCE_MESSAGE_SCOPE],
    });
  }

  async getConversations(input: GetConversationsInput): Promise<EbayRequestResult<EbayMessageConversationsListResponse>> {
    const params = new URLSearchParams({
      conversation_type: input.conversationType,
    });

    if (typeof input.limit === 'number') {
      params.set('limit', String(input.limit));
    }

    if (typeof input.offset === 'number') {
      params.set('offset', String(input.offset));
    }

    if (input.otherPartyUsername?.trim()) {
      params.set('other_party_username', input.otherPartyUsername.trim());
    }

    return this.request<EbayMessageConversationsListResponse>(
      'GET',
      `/commerce/message/v1/conversation?${params.toString()}`,
    );
  }

  async getConversation(
    conversationId: string,
    conversationType: EbayMessageConversationType,
    options: { limit?: number; offset?: number } = {},
  ): Promise<EbayRequestResult<EbayMessageConversationResponse>> {
    const params = new URLSearchParams({
      conversation_type: conversationType,
    });

    if (typeof options.limit === 'number') {
      params.set('limit', String(options.limit));
    }

    if (typeof options.offset === 'number') {
      params.set('offset', String(options.offset));
    }

    return this.request<EbayMessageConversationResponse>(
      'GET',
      `/commerce/message/v1/conversation/${encodeURIComponent(conversationId)}?${params.toString()}`,
    );
  }

  async sendMessage(input: EbaySendMessageRequest): Promise<EbayRequestResult<EbaySendMessageResponse>> {
    return this.request<EbaySendMessageResponse>('POST', '/commerce/message/v1/send_message', input);
  }
}
