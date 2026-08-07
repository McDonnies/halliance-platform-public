export type AircallHttpRequestSuccess<T> = {
  ok: true;
  data: T;
  status: number;
};

export type AircallHttpRequestFailure = {
  ok: false;
  error: string;
  status?: number;
};

export type AircallHttpRequestResult<T> = AircallHttpRequestSuccess<T> | AircallHttpRequestFailure;

export type AircallHttpLogger = Pick<Console, 'error' | 'warn' | 'info'>;

export type AircallHttpSessionResponse = {
  accessToken?: string;
  idToken?: string;
  refreshToken?: string;
  expiresIn?: number;
};

export type AircallHttpConversationItem = {
  ID?: string | null;
  assigned?: {
    to?: {
      entity?: {
        email?: string | null;
      } | null;
    } | null;
  } | null;
  externalEntity?: {
    entity?: {
      extracts?: Array<{
        externalID?: string | null;
      }> | null;
    } | null;
  } | null;
};

export type AircallHttpConversationsResponse = {
  data?: {
    getAircallWorkspaceConversations?: {
      items?: AircallHttpConversationItem[] | null;
    } | null;
  } | null;
};

export type AircallHttpAssignConversationResult = {
  __typename?: string | null;
  ID?: string | null;
  code?: string | null;
  message?: string | null;
};

export type AircallHttpAssignConversationResponse = {
  data?: {
    assignAircallWorkspaceConversation?: AircallHttpAssignConversationResult | null;
  } | null;
};

export type AircallHttpReopenConversationResult = {
  __typename?: string | null;
  ID?: string | null;
  code?: string | null;
  message?: string | null;
  closedAt?: string | null;
  lastTransitionAt?: string | null;
  status?: string | null;
  updatedAt?: string | null;
};

export type AircallHttpReopenConversationResponse = {
  data?: {
    reopenAircallWorkspaceConversation?: AircallHttpReopenConversationResult | null;
  } | null;
};
