import type {
  EbayEnvironment,
  EbayLogger,
  EbayOrder,
  EbayRequestResult,
} from '../types.js';
import { EbayUserApiClientBase } from '../shared/index.js';

const FULFILLMENT_READONLY_SCOPE = 'https://api.ebay.com/oauth/api_scope/sell.fulfillment.readonly';

type EbayFulfillmentOrderApiClientOptions = {
  accessToken?: string;
  clientId?: string;
  clientSecret?: string;
  environment?: EbayEnvironment;
  logger?: EbayLogger;
  refreshToken?: string;
  scopes?: string[];
};

export class EbayFulfillmentOrderApiClient extends EbayUserApiClientBase {
  constructor(options: EbayFulfillmentOrderApiClientOptions = {}) {
    super({
      ...options,
      scopes: options.scopes?.length ? options.scopes : [FULFILLMENT_READONLY_SCOPE],
    });
  }

  public async getOrder(orderId: string): Promise<EbayRequestResult<EbayOrder>> {
    return this.request<EbayOrder>('GET', `/sell/fulfillment/v1/order/${encodeURIComponent(orderId)}`);
  }
}
