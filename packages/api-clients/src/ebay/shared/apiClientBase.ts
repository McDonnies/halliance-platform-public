import axios, { type AxiosResponse } from 'axios';

import type {
  EbayEnvironment,
  EbayLogger,
  EbayRequestResult,
} from '../types.js';

const DEFAULT_ENVIRONMENT: EbayEnvironment = 'PRODUCTION';

type EbayApiClientBaseOptions = {
  environment?: EbayEnvironment;
  logger?: EbayLogger;
};

export abstract class EbayApiClientBase {
  protected readonly environment: EbayEnvironment;
  protected readonly logger: EbayLogger;
  protected readonly baseUrl: string;

  protected constructor(options: EbayApiClientBaseOptions = {}) {
    this.environment = options.environment ?? DEFAULT_ENVIRONMENT;
    this.logger = options.logger ?? console;
    this.baseUrl = this.environment === 'PRODUCTION' ? 'https://api.ebay.com' : 'https://api.sandbox.ebay.com';
  }

  protected async request<T>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    body?: unknown,
    retryOnUnauthorized = true,
  ): Promise<EbayRequestResult<T>> {
    const token = await this.getToken();
    if (!token) {
      return {
        ok: false,
        error: this.getMissingTokenErrorMessage(),
      };
    }

    try {
      const response = await axios.request<T>({
        baseURL: this.baseUrl,
        method,
        url: path,
        data: body,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
      });

      return this.toSuccessResult(response);
    } catch (error) {
      if (retryOnUnauthorized && axios.isAxiosError(error) && error.response?.status === 401) {
        const retried = await this.retryUnauthorizedRequest();
        if (retried) {
          return this.request<T>(method, path, body, false);
        }
      }

      return this.handleRequestError(error);
    }
  }

  protected abstract getToken(): Promise<string | null>;

  protected getMissingTokenErrorMessage(): string {
    return 'Failed to acquire eBay token';
  }

  protected async retryUnauthorizedRequest(): Promise<boolean> {
    return false;
  }

  protected toSuccessResult<T>(response: AxiosResponse<T>): EbayRequestResult<T> {
    return {
      ok: true,
      data: response.data,
      status: response.status,
      headers: this.normalizeHeaders(response.headers),
    };
  }

  protected normalizeHeaders(headers: AxiosResponse['headers']): Record<string, string | undefined> {
    const locationHeader = headers?.location;
    return {
      location: Array.isArray(locationHeader) ? locationHeader[0] : locationHeader,
    };
  }

  protected handleRequestError<T>(error: unknown): EbayRequestResult<T> {
    if (axios.isAxiosError(error)) {
      const message =
        (typeof error.response?.data === 'object' &&
        error.response?.data &&
        'message' in error.response.data &&
        typeof error.response.data.message === 'string'
          ? error.response.data.message
          : null) ||
        (error.response?.data &&
        typeof error.response.data === 'object' &&
        'errors' in error.response.data
          ? JSON.stringify((error.response.data as { errors: unknown }).errors)
          : null) ||
        error.message ||
        'Unknown eBay error';

      this.logger.error({ message, status: error.response?.status, data: error.response?.data }, 'eBay request failed');

      return {
        ok: false,
        error: message,
        status: error.response?.status,
        headers: error.response ? this.normalizeHeaders(error.response.headers) : undefined,
      };
    }

    const message = error instanceof Error ? error.message : 'Unknown eBay error';
    this.logger.error({ message }, 'eBay request failed');
    return { ok: false, error: message };
  }
}
