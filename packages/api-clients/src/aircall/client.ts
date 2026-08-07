import axios from 'axios';

import type {
  AircallCallResponse,
  AircallTeamsResponse,
  AircallLogger,
  AircallRequestResult,
  AircallSmsSendPayload,
  AircallSmsSendResponse,
  AircallTranscriptionResponse,
  AircallUserResponse,
  AircallUserUpdatePayload,
  AircallUsersListParams,
  AircallUsersResponse,
} from './types.js';

const AIRCALL_API_BASE_URL = 'https://api.aircall.io/v1';
const AIRCALL_API_V2_BASE_URL = 'https://api.aircall.io/v2';

export class AircallClient {
  private readonly apiId: string;
  private readonly apiToken: string;
  private readonly logger: AircallLogger;

  constructor(
    apiId = process.env.AIRCALL_API_ID ?? '',
    apiToken = process.env.AIRCALL_API_TOKEN ?? '',
    logger: AircallLogger = console,
  ) {
    this.apiId = apiId.trim();
    this.apiToken = apiToken.trim();
    this.logger = logger;
  }

  isConfigured(): boolean {
    return this.apiId.length > 0 && this.apiToken.length > 0;
  }

  async getCall(callId: string): Promise<AircallRequestResult<AircallCallResponse>> {
    if (!this.isConfigured()) {
      return {
        ok: false,
        error: 'AIRCALL_API_ID or AIRCALL_API_TOKEN is not configured',
      };
    }

    try {
      const response = await axios.get<AircallCallResponse>(
        `${AIRCALL_API_BASE_URL}/calls/${encodeURIComponent(callId)}`,
        {
          auth: {
            username: this.apiId,
            password: this.apiToken,
          },
          headers: {
            Accept: 'application/json',
          },
        },
      );

      return {
        ok: true,
        data: response.data,
        status: response.status,
      };
    } catch (error) {
      return this.handleRequestError(error);
    }
  }

  async getTeams(): Promise<AircallRequestResult<AircallTeamsResponse>> {
    if (!this.isConfigured()) {
      return {
        ok: false,
        error: 'AIRCALL_API_ID or AIRCALL_API_TOKEN is not configured',
      };
    }

    try {
      const response = await axios.get<AircallTeamsResponse>(
        `${AIRCALL_API_BASE_URL}/teams`,
        {
          auth: {
            username: this.apiId,
            password: this.apiToken,
          },
          headers: {
            Accept: 'application/json',
          },
        },
      );

      return {
        ok: true,
        data: response.data,
        status: response.status,
      };
    } catch (error) {
      return this.handleRequestError(error);
    }
  }

  async getUserByEmail(email: string): Promise<AircallRequestResult<AircallUserResponse>> {
    if (!this.isConfigured()) {
      return {
        ok: false,
        error: 'AIRCALL_API_ID or AIRCALL_API_TOKEN is not configured',
      };
    }

    try {
      const response = await axios.get<AircallUserResponse>(
        `${AIRCALL_API_BASE_URL}/users/${encodeURIComponent(email)}`,
        {
          auth: {
            username: this.apiId,
            password: this.apiToken,
          },
          headers: {
            Accept: 'application/json',
          },
        },
      );

      return {
        ok: true,
        data: response.data,
        status: response.status,
      };
    } catch (error) {
      return this.handleRequestError(error);
    }
  }

  async getUsers(
    params: AircallUsersListParams = {},
  ): Promise<AircallRequestResult<AircallUsersResponse>> {
    if (!this.isConfigured()) {
      return {
        ok: false,
        error: 'AIRCALL_API_ID or AIRCALL_API_TOKEN is not configured',
      };
    }

    try {
      const response = await axios.get<AircallUsersResponse>(
        `${AIRCALL_API_V2_BASE_URL}/users`,
        {
          auth: {
            username: this.apiId,
            password: this.apiToken,
          },
          headers: {
            Accept: 'application/json',
          },
          params,
        },
      );

      return {
        ok: true,
        data: response.data,
        status: response.status,
      };
    } catch (error) {
      return this.handleRequestError(error);
    }
  }

  async updateUser(
    userId: string,
    payload: AircallUserUpdatePayload,
  ): Promise<AircallRequestResult<AircallUserResponse>> {
    if (!this.isConfigured()) {
      return {
        ok: false,
        error: 'AIRCALL_API_ID or AIRCALL_API_TOKEN is not configured',
      };
    }

    try {
      const response = await axios.put<AircallUserResponse>(
        `${AIRCALL_API_V2_BASE_URL}/users/${encodeURIComponent(userId)}`,
        payload,
        {
          auth: {
            username: this.apiId,
            password: this.apiToken,
          },
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
        },
      );

      return {
        ok: true,
        data: response.data,
        status: response.status,
      };
    } catch (error) {
      return this.handleRequestError(error);
    }
  }

  async sendSms(
    lineId: string,
    payload: AircallSmsSendPayload,
  ): Promise<AircallRequestResult<AircallSmsSendResponse>> {
    if (!this.isConfigured()) {
      return {
        ok: false,
        error: 'AIRCALL_API_ID or AIRCALL_API_TOKEN is not configured',
      };
    }

    try {
      const response = await axios.post<AircallSmsSendResponse>(
        `${AIRCALL_API_BASE_URL}/numbers/${encodeURIComponent(lineId)}/messages/send`,
        payload,
        {
          auth: {
            username: this.apiId,
            password: this.apiToken,
          },
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
        },
      );

      return {
        ok: true,
        data: response.data,
        status: response.status,
      };
    } catch (error) {
      return this.handleRequestError(error);
    }
  }

  async sendSmsInAgentConversation(
    lineId: string,
    payload: AircallSmsSendPayload,
  ): Promise<AircallRequestResult<AircallSmsSendResponse>> {
    if (!this.isConfigured()) {
      return {
        ok: false,
        error: 'AIRCALL_API_ID or AIRCALL_API_TOKEN is not configured',
      };
    }

    try {
      const response = await axios.post<AircallSmsSendResponse>(
        `${AIRCALL_API_BASE_URL}/numbers/${encodeURIComponent(lineId)}/messages/native/send`,
        payload,
        {
          auth: {
            username: this.apiId,
            password: this.apiToken,
          },
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
        },
      );

      return {
        ok: true,
        data: response.data,
        status: response.status,
      };
    } catch (error) {
      return this.handleRequestError(error);
    }
  }

  async getCallTranscription(callId: string): Promise<AircallRequestResult<AircallTranscriptionResponse>> {
    if (!this.isConfigured()) {
      return {
        ok: false,
        error: 'AIRCALL_API_ID or AIRCALL_API_TOKEN is not configured',
      };
    }

    try {
      const response = await axios.get<AircallTranscriptionResponse>(
        `${AIRCALL_API_BASE_URL}/calls/${encodeURIComponent(callId)}/transcription`,
        {
          auth: {
            username: this.apiId,
            password: this.apiToken,
          },
          headers: {
            Accept: 'application/json',
          },
        },
      );

      return {
        ok: true,
        data: response.data,
        status: response.status,
      };
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 404) {
        return {
          ok: true,
          data: { transcription: null },
          status: 404,
        };
      }

      return this.handleRequestError(error);
    }
  }

  private handleRequestError<T>(error: unknown): AircallRequestResult<T> {
    if (axios.isAxiosError(error)) {
      const message =
        (typeof error.response?.data === 'object' &&
        error.response?.data &&
        'message' in error.response.data &&
        typeof error.response.data.message === 'string'
          ? error.response.data.message
          : null) ||
        error.message ||
        'Unknown Aircall error';

      this.logger.error({ message, status: error.response?.status }, 'Aircall request failed');

      return {
        ok: false,
        error: message,
        status: error.response?.status,
      };
    }

    const message = error instanceof Error ? error.message : 'Unknown Aircall error';
    this.logger.error({ message }, 'Aircall request failed');

    return {
      ok: false,
      error: message,
    };
  }
}
