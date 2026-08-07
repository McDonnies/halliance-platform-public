import {
  EbayFulfillmentOrderApiClient,
  EbayMessageApiClient,
  EbayUserNotificationApiClient,
} from '@halliance/api-clients';

export type EbayAccountConfig = {
  id: string;
  refreshToken: string;
};

export class EbayAccountRegistry {
  private readonly accounts: EbayAccountConfig[];

  constructor(accounts: EbayAccountConfig[]) {
    this.accounts = accounts;
  }

  static fromEnv(env: NodeJS.ProcessEnv = process.env): EbayAccountRegistry {
    const configuredIds = this.parseAccountIds(env.EBAY_ACCOUNT_IDS);
    return new EbayAccountRegistry(
      configuredIds.map((id) => {
        const envKey = this.toEnvKey(id);
        const refreshToken = this.requireEnvValue(env, `EBAY_ACCOUNT_${envKey}_REFRESH_TOKEN`);

        return {
          id,
          refreshToken,
        };
      }),
    );
  }

  isEmpty(): boolean {
    return this.accounts.length === 0;
  }

  listAccounts(): EbayAccountConfig[] {
    return [...this.accounts];
  }

  resolveById(accountId: string | null | undefined): EbayAccountConfig | null {
    const normalized = EbayAccountRegistry.normalize(accountId);
    if (!normalized) {
      return null;
    }

    return this.accounts.find((account) => account.id === normalized) ?? null;
  }

  createOrderClient(account: EbayAccountConfig): EbayFulfillmentOrderApiClient {
    return new EbayFulfillmentOrderApiClient({
      refreshToken: account.refreshToken,
    });
  }

  createMessageClient(account: EbayAccountConfig): EbayMessageApiClient {
    return new EbayMessageApiClient({
      refreshToken: account.refreshToken,
    });
  }

  createNotificationClient(account: EbayAccountConfig, scopes?: string[]): EbayUserNotificationApiClient {
    return new EbayUserNotificationApiClient({
      refreshToken: account.refreshToken,
      scopes,
    });
  }

  getSourceLabel(account: EbayAccountConfig): string {
    return `eBay (${account.id})`;
  }

  static buildWebhookEndpoint(endpointBase: string, accountId: string | null | undefined): string {
    const normalizedBase = endpointBase.trim().replace(/\/+$/, '');
    const normalizedAccountId = this.normalize(accountId);

    if (!normalizedAccountId) {
      return normalizedBase;
    }

    if (normalizedBase.endsWith(`/${encodeURIComponent(normalizedAccountId)}`)) {
      return normalizedBase;
    }

    return `${normalizedBase}/${encodeURIComponent(normalizedAccountId)}`;
  }

  private static parseAccountIds(rawValue: string | undefined): string[] {
    const normalized = this.normalize(rawValue);
    if (!normalized) {
      return [];
    }

    return [...new Set(normalized.split(',').map((item) => this.normalize(item)).filter((item): item is string => Boolean(item)))];
  }

  private static requireEnvValue(env: NodeJS.ProcessEnv, key: string): string {
    const value = this.normalize(env[key]);
    if (!value) {
      throw new Error(`${key} must be configured`);
    }

    return value;
  }

  private static toEnvKey(value: string): string {
    return value.trim().replace(/[^a-zA-Z0-9]+/g, '_').toUpperCase();
  }

  private static normalize(value: string | null | undefined): string | null {
    const normalized = value?.trim();
    return normalized ? normalized : null;
  }
}
