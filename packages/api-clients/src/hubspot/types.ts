export type HubSpotRequestSuccess<T> = {
  ok: true;
  data: T;
  status: number;
};

export type HubSpotRequestFailure = {
  ok: false;
  error: string;
  status?: number;
};

export type HubSpotRequestResult<T> = HubSpotRequestSuccess<T> | HubSpotRequestFailure;

export type HubSpotAssociationType = {
  category: string;
  typeId: number;
  label?: string | null;
};

export type HubSpotAssociation = {
  toObjectId: number;
  associationTypes: HubSpotAssociationType[];
};

export type HubSpotAssociationsResponse = {
  results: HubSpotAssociation[];
};

export type HubSpotPaging = {
  next?: {
    after?: string | null;
    link?: string | null;
  } | null;
};

export type HubSpotCommunicationProperties = {
  hs_communication_body?: string | null;
  hs_communication_channel_type?: string | null;
  hs_createdate?: string | null;
  hs_lastmodifieddate?: string | null;
  hs_object_id?: string | null;
};

export type HubSpotCommunicationResponse = {
  id: string;
  properties: HubSpotCommunicationProperties;
  createdAt?: string;
  updatedAt?: string;
  archived?: boolean;
  url?: string;
};

export type HubSpotCallProperties = {
  hs_call_body?: string | null;
  hs_call_title?: string | null;
  hs_call_duration?: string | null;
  hs_createdate?: string | null;
  hs_lastmodifieddate?: string | null;
  hs_object_id?: string | null;
};

export type HubSpotCallResponse = {
  id: string;
  properties: HubSpotCallProperties;
  createdAt?: string;
  updatedAt?: string;
  archived?: boolean;
  url?: string;
};

export type HubSpotContactProperties = {
  createdate?: string | null;
  email?: string | null;
  firstname?: string | null;
  lastname?: string | null;
  phone?: string | null;
  mobilephone?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
  country?: string | null;
  company?: string | null;
  hubspot_owner_id?: string | null;
  ebay_user_id?: string | null;
  salesiq_chat_id?: string | null;
};

export type HubSpotContactResponse = {
  id: string;
  properties: HubSpotContactProperties;
  createdAt?: string;
  updatedAt?: string;
  archived?: boolean;
  url?: string;
};

export type HubSpotContactSearchResponse = {
  total?: number;
  results: HubSpotContactResponse[];
  paging?: HubSpotPaging;
};

export type HubSpotDealSearchResponse = {
  total?: number;
  results: HubSpotDealResponse[];
  paging?: HubSpotPaging;
};

export type HubSpotGenericObjectProperties = Record<string, string | null | undefined>;

export type HubSpotGenericObjectResponse<TProperties extends HubSpotGenericObjectProperties = HubSpotGenericObjectProperties> = {
  id: string;
  properties: TProperties;
  createdAt?: string;
  updatedAt?: string;
  archived?: boolean;
  associations?: Record<string, unknown>;
  url?: string;
};

export type HubSpotGenericSearchResponse<TProperties extends HubSpotGenericObjectProperties = HubSpotGenericObjectProperties> = {
  total?: number;
  results: Array<HubSpotGenericObjectResponse<TProperties>>;
  paging?: HubSpotPaging;
};

export type HubSpotTeamResponse = {
  id: string;
  name?: string | null;
  userIds?: string[] | null;
  secondaryUserIds?: string[] | null;
};

export type HubSpotTeamsResponse = {
  results: HubSpotTeamResponse[];
};

export type HubSpotSearchFilter = {
  propertyName: string;
  operator: string;
  value?: string;
  values?: string[];
  highValue?: string;
};

export type HubSpotSearchFilterGroup = {
  filters: HubSpotSearchFilter[];
};

export type HubSpotSearchSort = {
  propertyName: string;
  direction: 'ASCENDING' | 'DESCENDING';
};

export type HubSpotContactSearchRequest = {
  filterGroups: HubSpotSearchFilterGroup[];
  properties?: string[];
  sorts?: HubSpotSearchSort[];
  limit?: number;
};

export type HubSpotObjectSearchRequest = {
  filterGroups?: HubSpotSearchFilterGroup[];
  properties?: string[];
  sorts?: HubSpotSearchSort[];
  limit?: number;
  after?: string;
  query?: string;
};

export type HubSpotEmailProperties = {
  hs_email_subject?: string | null;
  hs_email_text?: string | null;
  hs_email_html?: string | null;
  hs_email_from_email?: string | null;
  hs_email_direction?: string | null;
  hs_email_status?: string | null;
  hs_createdate?: string | null;
  hs_lastmodifieddate?: string | null;
  hs_object_id?: string | null;
};

export type HubSpotEmailResponse = {
  id: string;
  properties: HubSpotEmailProperties;
  createdAt?: string;
  updatedAt?: string;
  archived?: boolean;
  url?: string;
};

export type HubSpotTaskProperties = {
  hs_createdate?: string | null;
  hs_lastmodifieddate?: string | null;
  hs_queue_membership_ids?: string | null;
  hs_task_subject?: string | null;
  hs_task_body?: string | null;
  hs_task_status?: string | null;
  hs_task_priority?: string | null;
  hs_task_type?: string | null;
  hs_timestamp?: string | null;
};

export type HubSpotTaskResponse = {
  id: string;
  properties: HubSpotTaskProperties;
  createdAt?: string;
  updatedAt?: string;
  archived?: boolean;
  url?: string;
};

export type HubSpotQueueDefinition = {
  name?: string | null;
  accessType?: string | null;
  ownerId?: number | null;
  portalId?: number | null;
  id?: number | null;
  createdAt?: number | null;
  lastUpdated?: number | null;
  deletedAt?: number | null;
};

export type HubSpotQueueResponse = {
  definition?: HubSpotQueueDefinition | null;
  engagementIds?: Array<number | string> | null;
  userParticipants?: unknown[] | null;
};

export type HubSpotConversationThread = {
  id: string;
  createdAt?: string;
  status?: string | null;
  originalChannelId?: string | null;
  originalChannelAccountId?: string | null;
  latestMessageTimestamp?: string | null;
  latestMessageSentTimestamp?: string | null;
  latestMessageReceivedTimestamp?: string | null;
  assignedTo?: string | null;
  spam?: boolean;
  inboxId?: string | null;
  associatedContactId?: string | null;
  archived?: boolean;
};

export type HubSpotConversationThreadsResponse = {
  results: HubSpotConversationThread[];
  paging?: HubSpotPaging;
};

export type HubSpotConversationParticipant = {
  actorId?: string | null;
  deliveryIdentifier?: {
    type?: string | null;
    value?: string | null;
  } | null;
};

export type HubSpotConversationMessage = {
  id: string;
  conversationsThreadId?: string | null;
  createdAt?: string;
  updatedAt?: string;
  createdBy?: string | null;
  client?: {
    clientType?: string | null;
  } | null;
  senders?: HubSpotConversationParticipant[];
  recipients?: HubSpotConversationParticipant[];
  archived?: boolean;
  text?: string | null;
  richText?: string | null;
  attachments?: unknown[];
  truncationStatus?: string | null;
  status?: {
    statusType?: string | null;
  } | null;
  direction?: string | null;
  channelId?: string | null;
  channelAccountId?: string | null;
  type?: string | null;
};

export type HubSpotConversationMessagesResponse = {
  results: HubSpotConversationMessage[];
  paging?: HubSpotPaging;
};

export type HubSpotAssociationReferenceType = {
  associationCategory: string;
  associationTypeId: number;
};

export type HubSpotCreateAssociation = {
  to: {
    id: string;
  };
  types: HubSpotAssociationReferenceType[];
};

export type HubSpotCreateNoteInput = {
  body: string;
  timestamp?: string;
  associations?: HubSpotCreateAssociation[];
};

export type HubSpotCreateDealOwnerSyncActivityInput = {
  contactId: string;
  dealId: string;
  body: string;
  ownerId: string;
  timestamp?: string;
};

export type HubSpotNoteProperties = {
  hs_note_body?: string | null;
  hs_timestamp?: string | null;
  hs_createdate?: string | null;
  hs_lastmodifieddate?: string | null;
  hs_object_id?: string | null;
};

export type HubSpotNoteResponse = {
  id: string;
  properties: HubSpotNoteProperties;
  createdAt?: string;
  updatedAt?: string;
  archived?: boolean;
};

export type HubSpotDealProperties = {
  dealname?: string | null;
  amount?: string | null;
  closedate?: string | null;
  hs_pinned_engagement_id?: string | null;
  lead_temperature?: string | null;
  hubspot_owner_id?: string | null;
  hubspot_team_id?: string | null;
  dealstage?: string | null;
  pipeline?: string | null;
  createdate?: string | null;
  notes_last_updated?: string | null;
  hs_is_closed?: string | null;
  utm_campaign?: string | null;
  utm_medium?: string | null;
  utm_content?: string | null;
  utm_source?: string | null;
  utm_term?: string | null;
  countryregion?: string | null;
  stateregion?: string | null;
  city?: string | null;
  postal_code?: string | null;
  base_required?: string | null;
  cemetery_address?: string | null;
  cemetery_contact_email?: string | null;
  cemetery_contact_person?: string | null;
  cemetery_contact_phone?: string | null;
  cemetery_drawing__design_approval_required?: string | null;
  cemetery_fee_amount?: string | null;
  cemetery_fee_required?: string | null;
  cemetery_notes?: string | null;
  cemetery_name?: string | null;
  cemetery_phone?: string | null;
  client_approval_before_production?: string | null;
  color_restrictions?: string | null;
  foundation_depth?: string | null;
  foundation_height?: string | null;
  foundation_required?: string | null;
  foundation_type?: string | null;
  foundation_width?: string | null;
  headstone_type?: string | null;
  installation_by?: string | null;
  installation_restrictions?: string | null;
  insurance_required?: string | null;
  lot?: string | null;
  max_size_depth?: string | null;
  max_size_height?: string | null;
  max_size_width?: string | null;
  permit_required?: string | null;
  section?: string | null;
  thickness_limit?: string | null;
  vase_allowed?: string | null;
  hs_object_id?: string | null;
  missed_call_unresolved?: string | null;
  unread_sms_unresolved?: string | null;
  aircall_first_response_pending?: string | null;
  aircall_first_response_owner_id?: string | null;
  aircall_missed_call_entrypoint?: string | null;
  unread_email_unresolved?: string | null;
};

export type HubSpotPipelineStage = {
  id?: string | null;
  stageId?: string | null;
  label?: string | null;
  active?: boolean | null;
};

export type HubSpotPipelinesResponse =
  | Array<{
      id?: string | null;
      pipelineId?: string | null;
      label?: string | null;
      active?: boolean | null;
      stages?: HubSpotPipelineStage[] | null;
    }>
  | {
      results?: Array<{
        id?: string | null;
        pipelineId?: string | null;
        label?: string | null;
        active?: boolean | null;
        stages?: HubSpotPipelineStage[] | null;
      }> | null;
    };

export type HubSpotDealAssociation = {
  id: string;
  type?: string | null;
};

export type HubSpotDealAssociations = {
  contacts?: {
    results?: HubSpotDealAssociation[] | null;
  } | null;
};

export type HubSpotDealResponse = {
  id: string;
  properties: HubSpotDealProperties;
  associations?: HubSpotDealAssociations;
  createdAt?: string;
  updatedAt?: string;
  archived?: boolean;
  url?: string;
};

export type HubSpotUpdateNoteInput = {
  body?: string;
  timestamp?: string;
};

export type HubSpotObjectUpdateResponse = {
  id: string;
  properties?: Record<string, string | null | undefined>;
  createdAt?: string;
  updatedAt?: string;
  archived?: boolean;
};

export type HubSpotUpdateDealInput = {
  properties: Record<string, string | null | undefined>;
};

export type HubSpotCreateObjectInput = {
  properties: HubSpotGenericObjectProperties;
  associations?: HubSpotCreateObjectAssociation[];
};

export type HubSpotObjectSchemaAssociation = {
  fromObjectTypeId?: string | null;
  toObjectTypeId?: string | null;
  name?: string | null;
  id?: string | null;
};

export type HubSpotObjectSchemaProperty = {
  name?: string | null;
  label?: string | null;
  type?: string | null;
  fieldType?: string | null;
  hasUniqueValue?: boolean | null;
  options?: Array<{
    label?: string | null;
    value?: string | null;
  }> | null;
};

export type HubSpotObjectSchema = {
  objectTypeId?: string | null;
  name?: string | null;
  labels?: {
    singular?: string | null;
    plural?: string | null;
  } | null;
  primaryDisplayProperty?: string | null;
  requiredProperties?: string[] | null;
  searchableProperties?: string[] | null;
  properties?: HubSpotObjectSchemaProperty[] | null;
  associations?: HubSpotObjectSchemaAssociation[] | null;
};

export type HubSpotAssociationLabel = {
  category?: string | null;
  typeId?: number | null;
  label?: string | null;
};

export type HubSpotAssociationLabelsResponse = {
  results?: HubSpotAssociationLabel[] | null;
};

export type HubSpotOwnerTeam = {
  id?: string | null;
  name?: string | null;
  primary?: boolean;
};

export type HubSpotOwnerResponse = {
  id?: string;
  email?: string | null;
  type?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  userId?: number | string | null;
  archived?: boolean;
  teams?: HubSpotOwnerTeam[] | null;
};

export type HubSpotUserProperties = {
  hubspot_owner_id?: string | null;
};

export type HubSpotUserResponse = {
  id: string;
  properties: HubSpotUserProperties;
  createdAt?: string;
  updatedAt?: string;
  archived?: boolean;
  url?: string;
};

export type HubSpotUserSearchResponse = {
  total?: number;
  results: HubSpotUserResponse[];
};

export type HubSpotLogger = Pick<Console, 'error' | 'warn' | 'info'>;

export type HubSpotCreateObjectAssociation = {
  to: {
    id: string;
  };
  types: HubSpotAssociationReferenceType[];
};

export type HubSpotCreateContactInput = {
  properties: Record<string, string>;
  associations?: HubSpotCreateObjectAssociation[];
};

export type HubSpotCreateDealInput = {
  properties: Record<string, string>;
  associations?: HubSpotCreateObjectAssociation[];
};

export type HubSpotPublicAppConfig = {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  hapikey?: string;
  appId?: string;
};

export type HubSpotOAuthTokenResponse = {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  token_type: string;
};

export type HubSpotChannelCapability = {
  deliveryIdentifierTypes: string[];
  richText?: string[];
  allowConversationStart?: boolean;
  allowMultipleRecipients?: boolean;
  allowInlineImages?: boolean;
  allowOutgoingMessages?: boolean;
  outgoingAttachmentTypes?: string[];
  threadingModel?: 'DELIVERY_IDENTIFIER' | 'INTEGRATION_THREAD_ID' | string;
};

export type HubSpotCreateChannelRequest = {
  name: string;
  webhookUrl: string;
  channelDescription?: string;
  capabilities: HubSpotChannelCapability;
};

export type HubSpotUpdateChannelRequest = Partial<HubSpotCreateChannelRequest>;

export type HubSpotChannelResponse = {
  id: string;
  name?: string;
  webhookUrl?: string;
  channelDescription?: string;
  capabilities?: HubSpotChannelCapability;
  createdAt?: string;
  updatedAt?: string;
  archived?: boolean;
};

export type HubSpotChannelsListResponse = {
  results: HubSpotChannelResponse[];
};

export type HubSpotInboxResponse = {
  id: string;
  name?: string;
  type?: 'INBOX' | 'HELP_DESK' | string;
  createdAt?: string;
  updatedAt?: string;
  archived?: boolean;
};

export type HubSpotInboxesListResponse =
  | HubSpotInboxResponse[]
  | {
      results?: HubSpotInboxResponse[];
    };

export type HubSpotDeliveryIdentifier = {
  type: string;
  value: string;
};

export type HubSpotChannelAccountRequest = {
  name: string;
  inboxId: string;
  deliveryIdentifier: HubSpotDeliveryIdentifier;
};

export type HubSpotChannelAccountResponse = {
  id: string;
  name?: string;
  inboxId?: string;
  deliveryIdentifier?: HubSpotDeliveryIdentifier;
  createdAt?: string;
  updatedAt?: string;
  archived?: boolean;
};

export type HubSpotChannelAccountsListResponse = {
  results: HubSpotChannelAccountResponse[];
};

export type HubSpotChannelMessageParticipant = {
  deliveryIdentifier: HubSpotDeliveryIdentifier;
  name?: string;
};

export type HubSpotSendMessageRequest = {
  channelAccountId: string;
  messageDirection: 'INCOMING' | 'OUTGOING';
  text: string;
  senders: HubSpotChannelMessageParticipant[];
  recipients: HubSpotChannelMessageParticipant[];
  richText?: string;
  integrationThreadId?: string;
};

export type HubSpotChannelMessageResponse = {
  id: string;
  text?: string;
  messageDirection?: string;
  channelAccountId?: string;
  integrationThreadId?: string | null;
  createdAt?: string;
  updatedAt?: string;
  archived?: boolean;
};
