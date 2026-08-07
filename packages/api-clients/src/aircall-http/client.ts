import axios from 'axios';

import type {
  AircallHttpAssignConversationResponse,
  AircallHttpConversationsResponse,
  AircallHttpLogger,
  AircallHttpReopenConversationResponse,
  AircallHttpRequestResult,
  AircallHttpSessionResponse,
} from './types.js';

const AIRCALL_AUTH_BASE_URL = 'https://id.aircall.io';
const AIRCALL_HTTP_BASE_URL = 'https://workspace.aircall.io';

export class AircallHttpClient {
  private readonly email: string;
  private readonly password: string;
  private readonly logger: AircallHttpLogger;

  constructor(
    email = process.env.AIRCALL_HTTP_EMAIL ?? '',
    password = process.env.AIRCALL_HTTP_PASSWORD ?? '',
    logger: AircallHttpLogger = console,
  ) {
    this.email = email.trim();
    this.password = password.trim();
    this.logger = logger;
  }

  isConfigured(): boolean {
    return this.email.length > 0 && this.password.length > 0;
  }

  async createSession(): Promise<AircallHttpRequestResult<AircallHttpSessionResponse>> {
    if (!this.isConfigured()) {
      return {
        ok: false,
        error: 'AIRCALL_HTTP_EMAIL or AIRCALL_HTTP_PASSWORD is not configured',
      };
    }

    try {
      const response = await axios.post<AircallHttpSessionResponse>(
        `${AIRCALL_AUTH_BASE_URL}/auth/v1/users/session`,
        {
          email: this.email,
          password: this.password,
        },
        {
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

  async findConversationsByPhone(phone: string): Promise<AircallHttpRequestResult<AircallHttpConversationsResponse>> {
    const sessionResult = await this.createSession();
    if (!sessionResult.ok) {
      return sessionResult;
    }

    return this.graphqlRequest<AircallHttpConversationsResponse>(
      sessionResult.data.accessToken ?? '',
      'ConversationsList_Query',
      {
        query: 'query ConversationsList_Query($filters: AircallWorkspaceConversationsFilters, $pageRequest: AircallWorkspaceConversationsPageRequest) { getAircallWorkspaceConversations(filters: $filters, pageRequest: $pageRequest) { ... on PaginatedConversations { items { ID assigned { ... on ConversationAssigned { to { ... on PhoneTeammateResolver { entity { ... on PhoneTeammate { email } } } } } } externalEntity { ... on PhoneContactResolver { entity { ... on PhoneContact { extracts { externalID } } } } } } } } }',
        variables: {
          filters: {
            externalNumberOrContactTerm: phone,
            withGroupSmsMmsConversations: true,
          },
          pageRequest: {
            limit: 10,
            sort: 'desc',
          },
        },
      },
    );
  }

  async assignConversation(conversationId: string, agentId: string): Promise<AircallHttpRequestResult<AircallHttpAssignConversationResponse>> {
    const sessionResult = await this.createSession();
    if (!sessionResult.ok) {
      return sessionResult;
    }

    return this.graphqlRequest<AircallHttpAssignConversationResponse>(
      sessionResult.data.accessToken ?? '',
      'assignConversation_Mutation',
      {
        query: 'mutation assignConversation($ID: ID!, $agentID: ID!) { assignAircallWorkspaceConversation(ID: $ID, agentID: $agentID) { __typename ... on AircallWorkspaceConversation { ID } ... on UserInputException { code message } ... on UnprocessableResourceException { code message } ... on ResourceNotFoundException { code message } ... on GenericException { code message } } }',
        variables: {
          ID: conversationId,
          agentID: agentId,
        },
      },
    );
  }

  async reopenConversation(conversationId: string): Promise<AircallHttpRequestResult<AircallHttpReopenConversationResponse>> {
    const sessionResult = await this.createSession();
    if (!sessionResult.ok) {
      return sessionResult;
    }

    return this.graphqlRequest<AircallHttpReopenConversationResponse>(
      sessionResult.data.accessToken ?? '',
      'reopenConversation_Mutation',
      {
        query: 'mutation reopenConversation_Mutation($ID: ID!) { reopenAircallWorkspaceConversation(ID: $ID) { __typename ... on AircallWorkspaceConversation { ID closedAt lastTransitionAt status updatedAt __typename } ... on UserInputException { ...UserInputExceptionFragment __typename } ... on UnprocessableResourceException { ...UnprocessableResourceExceptionFragment __typename } ... on ResourceNotFoundException { ...ResourceNotFoundExceptionFragment __typename } ... on GenericException { ...GenericExceptionFragment __typename } } } fragment UserInputExceptionFragment on UserInputException { __typename code message issues { ...FieldExceptionFragment __typename } } fragment FieldExceptionFragment on FieldException { __typename ... on InvalidEnumException { code message options path __typename } ... on InvalidStringException { code message path validation __typename } ... on InvalidTypeException { code expected message path received __typename } ... on TooBigException { code maximum message path type __typename } ... on TooSmallException { code message minimum path type __typename } } fragment UnprocessableResourceExceptionFragment on UnprocessableResourceException { __typename code message unprocessableResource: resource } fragment ResourceNotFoundExceptionFragment on ResourceNotFoundException { __typename code message resource } fragment GenericExceptionFragment on GenericException { __typename code message }',
        variables: {
          ID: conversationId,
        },
      },
    );
  }

  private async graphqlRequest<T>(
    accessToken: string,
    operationName: string,
    payload: Record<string, unknown>,
  ): Promise<AircallHttpRequestResult<T>> {
    try {
      const response = await axios.post<T>(
        `${AIRCALL_HTTP_BASE_URL}/graphql?name=${encodeURIComponent(operationName)}`,
        payload,
        {
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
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

  private handleRequestError<T>(error: unknown): AircallHttpRequestResult<T> {
    if (axios.isAxiosError(error)) {
      const message =
        (typeof error.response?.data === 'object' &&
        error.response?.data &&
        'message' in error.response.data &&
        typeof error.response.data.message === 'string'
          ? error.response.data.message
          : null) ||
        error.message ||
        'Unknown Aircall HTTP error';

      this.logger.error({ message, status: error.response?.status }, 'Aircall HTTP request failed');

      return {
        ok: false,
        error: message,
        status: error.response?.status,
      };
    }

    const message = error instanceof Error ? error.message : 'Unknown Aircall HTTP error';
    this.logger.error({ message }, 'Aircall HTTP request failed');

    return {
      ok: false,
      error: message,
    };
  }
}
