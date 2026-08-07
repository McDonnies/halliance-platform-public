export type ZohoSalesIqRequestSuccess<T> = {
  ok: true;
  data: T;
  status: number;
};

export type ZohoSalesIqRequestFailure = {
  ok: false;
  error: string;
  status?: number;
};

export type ZohoSalesIqRequestResult<T> = ZohoSalesIqRequestSuccess<T> | ZohoSalesIqRequestFailure;

export type ZohoSalesIqLogger = Pick<Console, 'error' | 'warn' | 'info'>;

export type ZohoSalesIqTokenResponse = {
  access_token: string;
  scope?: string;
  api_domain?: string;
  token_type: string;
  expires_in: number;
};

export type ZohoSalesIqConversationMessage = {
  sequence_id: string;
  sender?: {
    name: string;
    id: string;
  };
  type: string;
  message: {
    text?: string;
  };
  time: string;
  last_message_time?: string;
  id: string;
  is_read?: boolean;
};

export type ZohoSalesIqConversationParticipant = {
  id?: string;
  name?: string;
  email?: string;
};

export type ZohoSalesIqConversationVisitor = {
  id?: string;
  email?: string;
  phone?: string;
  name?: string;
};

export type ZohoSalesIqConversationSummary = {
  id: string;
  app_id?: string;
  status?: string;
  updated_time?: string;
  end_time?: string;
  attended_time?: string;
  start_time?: string;
};

export type ZohoSalesIqConversationListResponse = {
  url: string;
  object: 'list';
  data: ZohoSalesIqConversationSummary[];
  more_data_available?: boolean;
};

export type ZohoSalesIqConversationDetails = {
  id: string;
  app_id?: string;
  status?: string;
  updated_time?: string;
  end_time?: string;
  attended_time?: string;
  start_time?: string;
  visitor?: ZohoSalesIqConversationVisitor;
  attender?: ZohoSalesIqConversationParticipant;
  owner?: ZohoSalesIqConversationParticipant;
};

export type ZohoSalesIqConversationDetailsResponse = {
  url: string;
  object: 'conversations';
  data: ZohoSalesIqConversationDetails;
};

export type ZohoSalesIqConversationMessagesResponse = {
  url: string;
  object: 'list';
  data: ZohoSalesIqConversationMessage[];
  more_data_available: boolean;
};
