import axios, { AxiosError, AxiosInstance, AxiosRequestConfig, AxiosResponse } from 'axios';

export class Cin7ApiError extends Error {
  readonly status: number | null;
  readonly responseData: unknown;
  readonly requestMethod: string | null;
  readonly requestUrl: string | null;
  readonly requestData: unknown;

  constructor(options: {
    message: string;
    status?: number | null;
    responseData?: unknown;
    requestMethod?: string | null;
    requestUrl?: string | null;
    requestData?: unknown;
  }) {
    super(options.message);
    this.name = 'Cin7ApiError';
    this.status = options.status ?? null;
    this.responseData = options.responseData;
    this.requestMethod = options.requestMethod ?? null;
    this.requestUrl = options.requestUrl ?? null;
    this.requestData = options.requestData;
  }
}

export class Cin7Client {
  private readonly client: AxiosInstance;
  private readonly maxRetries: number;
  private readonly baseRetryDelayMs: number;
  private readonly maxRetryDelayMs: number;

  constructor(
    private readonly accountId: string = process.env.CIN7_ACCOUNT_ID ?? '',
    private readonly appKey: string = process.env.CIN7_APP_KEY ?? '',
  ) {
    this.client = axios.create({
      baseURL: 'https://inventory.dearsystems.com/ExternalApi/v2',
      headers: {
        'Content-Type': 'application/json',
        'api-auth-accountid': this.accountId,
        'api-auth-applicationkey': this.appKey,
      },
    });
    this.maxRetries = Number(process.env.CIN7_RATE_LIMIT_RETRIES ?? 5);
    this.baseRetryDelayMs = Number(process.env.CIN7_RATE_LIMIT_BASE_DELAY_MS ?? 1000);
    this.maxRetryDelayMs = Number(process.env.CIN7_RATE_LIMIT_MAX_DELAY_MS ?? 30000);
  }

  isConfigured(): boolean {
    return this.accountId.trim().length > 0 && this.appKey.trim().length > 0;
  }

  async getProductById(id: string): Promise<any> {
    const response = await this.request<any>({
      url: '/product',
      method: 'GET',
      params: {
        ID: id,
        IncludeAttachments: true,
      },
    });

    return response.data.Products?.[0] || null;
  }

  async getProductBySku(sku: string): Promise<any> {
    const response = await this.request<any>({
      url: '/product',
      method: 'GET',
      params: {
        Sku: sku,
        IncludeAttachments: true,
      },
    });

    return response.data.Products?.[0] || null;
  }

  async getProducts(page = 1, limit = 100): Promise<{ products: any[]; total: number; page: number }> {
    const response = await this.request<any>({
      url: '/product',
      method: 'GET',
      params: {
        Page: page,
        Limit: limit,
      },
    });

    return {
      products: response.data.Products || [],
      total: response.data.Total || 0,
      page: response.data.Page || page,
    };
  }

  async getProductAvailabilityBySku(sku: string): Promise<any> {
    const response = await this.request<any>({
      url: '/ref/productavailability',
      method: 'GET',
      params: {
        Sku: sku,
        Limit: 100,
      },
    });

    return response.data.ProductAvailabilityList;
  }

  async createProduct(payload: Record<string, any>): Promise<any> {
    const response = await this.request<any>({
      url: '/product',
      method: 'POST',
      data: payload,
    });

    return response.data.Product || response.data.Products?.[0] || response.data;
  }

  async createProductAttachment(payload: Record<string, any>): Promise<any> {
    const response = await this.request<any>({
      url: '/product/attachments',
      method: 'POST',
      data: payload,
    });

    const contentType = String(response.headers['content-type'] ?? '').toLowerCase();
    if (contentType.includes('text/html')) {
      throw new Cin7ApiError({
        message: 'CIN7 ProductAttachments endpoint returned HTML instead of JSON',
        status: response.status ?? null,
        responseData: response.data,
        requestMethod: 'POST',
        requestUrl: '/product/attachments',
        requestData: payload,
      });
    }

    if (typeof response.data === 'string' && /<!doctype html|<html/i.test(response.data)) {
      throw new Cin7ApiError({
        message: 'CIN7 ProductAttachments endpoint returned HTML instead of JSON',
        status: response.status ?? null,
        responseData: response.data,
        requestMethod: 'POST',
        requestUrl: '/product/attachments',
        requestData: payload,
      });
    }

    return response.data.ProductAttachment || response.data.ProductAttachments?.[0] || response.data;
  }

  private async request<T>(config: AxiosRequestConfig, attempt = 0): Promise<AxiosResponse<T>> {
    try {
      return await this.client.request<T>(config);
    } catch (error) {
      if (!this.shouldRetry(error, attempt)) {
        if (axios.isAxiosError(error)) {
          throw this.toCin7ApiError(error);
        }

        throw error;
      }

      const delayMs = this.getRetryDelayMs(error, attempt);
      await this.sleep(delayMs);

      return this.request<T>(config, attempt + 1);
    }
  }

  private shouldRetry(error: unknown, attempt: number): error is AxiosError {
    if (!axios.isAxiosError(error)) {
      return false;
    }

    if (attempt >= this.maxRetries) {
      return false;
    }

    const status = error.response?.status;
    return status === 429 || status === 502 || status === 503 || status === 504;
  }

  private getRetryDelayMs(error: AxiosError, attempt: number): number {
    const retryAfter = error.response?.headers?.['retry-after'];
    const parsedRetryAfter = this.parseRetryAfterHeader(retryAfter);

    if (parsedRetryAfter !== null) {
      return parsedRetryAfter;
    }

    const exponentialDelay = this.baseRetryDelayMs * 2 ** attempt;
    const jitter = Math.floor(Math.random() * this.baseRetryDelayMs);

    return Math.min(exponentialDelay + jitter, this.maxRetryDelayMs);
  }

  private parseRetryAfterHeader(header: string | string[] | undefined): number | null {
    if (!header) {
      return null;
    }

    const value = Array.isArray(header) ? header[0] : header;
    const seconds = Number(value);
    if (!Number.isNaN(seconds)) {
      return Math.min(seconds * 1000, this.maxRetryDelayMs);
    }

    const date = Date.parse(value);
    if (Number.isNaN(date)) {
      return null;
    }

    return Math.min(Math.max(date - Date.now(), 0), this.maxRetryDelayMs);
  }

  private sleep(delayMs: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, delayMs));
  }

  private toCin7ApiError(error: AxiosError) {
    return new Cin7ApiError({
      message: this.extractErrorMessage(error),
      status: error.response?.status ?? null,
      responseData: error.response?.data,
      requestMethod: error.config?.method?.toUpperCase() ?? null,
      requestUrl: error.config?.url ?? null,
      requestData: error.config?.data,
    });
  }

  private extractErrorMessage(error: AxiosError): string {
    const responseData = error.response?.data;

    if (Array.isArray(responseData) && responseData.length > 0) {
      const firstItem = responseData[0];
      if (this.isObject(firstItem) && typeof firstItem.Exception === 'string' && firstItem.Exception.trim()) {
        return firstItem.Exception.trim();
      }

      if (this.isObject(firstItem) && typeof firstItem.Message === 'string' && firstItem.Message.trim()) {
        return firstItem.Message.trim();
      }
    }

    if (this.isObject(responseData)) {
      if (typeof responseData.Exception === 'string' && responseData.Exception.trim()) {
        return responseData.Exception.trim();
      }

      if (typeof responseData.Message === 'string' && responseData.Message.trim()) {
        return responseData.Message.trim();
      }

      if (typeof responseData.message === 'string' && responseData.message.trim()) {
        return responseData.message.trim();
      }
    }

    return error.message;
  }

  private isObject(value: unknown): value is Record<string, any> {
    return typeof value === 'object' && value !== null;
  }
}
