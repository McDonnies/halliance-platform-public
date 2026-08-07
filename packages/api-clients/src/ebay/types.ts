export type EbayRequestSuccess<T> = {
  ok: true;
  data: T;
  status: number;
  headers?: Record<string, string | undefined>;
};

export type EbayRequestFailure = {
  ok: false;
  error: string;
  status?: number;
  headers?: Record<string, string | undefined>;
};

export type EbayRequestResult<T> = EbayRequestSuccess<T> | EbayRequestFailure;

export type EbayLogger = Pick<Console, 'error' | 'warn' | 'info'>;

export type EbayEnvironment = 'SANDBOX' | 'PRODUCTION';

export type EbayOAuthConfig = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  environment: EbayEnvironment;
};

export type EbayTokenResponse = {
  access_token: string;
  expires_in: number;
  token_type: string;
  refresh_token?: string;
  refresh_token_expires_in?: number;
};

export type EbayConfig = {
  alertEmail: string;
};

export type EbayDestinationDeliveryConfig = {
  endpoint: string;
  verificationToken: string;
};

export type EbayDestinationStatus = 'ENABLED' | 'DISABLED' | 'MARKED_DOWN';

export type EbayDestinationPayload = {
  name: string;
  status: EbayDestinationStatus;
  deliveryConfig: EbayDestinationDeliveryConfig;
};

export type EbayDestination = {
  destinationId: string;
  name: string;
  status: EbayDestinationStatus;
  deliveryConfig: EbayDestinationDeliveryConfig;
};

export type EbayDestinationsListResponse = {
  total: number;
  destinations: EbayDestination[];
  href?: string;
  next?: string;
  limit?: number;
};

export type EbayTopicContext =
  | 'BUY'
  | 'SELL'
  | 'COMMERCE'
  | 'FINANCE'
  | 'IDENTITY'
  | 'MARKETING'
  | 'OTHER'
  | string;

export type EbayTopicScope = 'APPLICATION' | 'USER';
export type EbayTopicStatus = 'ENABLED' | 'DISABLED' | 'DEPRECATED';
export type EbayDeliveryProtocol = 'HTTPS';
export type EbayFormatType = 'JSON';

export type EbayTopicSupportedPayload = {
  deliveryProtocol: EbayDeliveryProtocol;
  deprecated?: boolean;
  format: EbayFormatType[];
  schemaVersion?: string;
};

export type EbayTopic = {
  authorizationScopes?: string[];
  context: EbayTopicContext;
  description: string;
  filterable: boolean;
  scope: EbayTopicScope;
  status: EbayTopicStatus;
  supportedPayloads?: EbayTopicSupportedPayload[];
  topicId: string;
};

export type EbayTopicsListResponse = {
  total: number;
  topics: EbayTopic[];
  href?: string;
  next?: string;
  limit?: number;
};

export type EbaySubscriptionStatus = 'ENABLED' | 'DISABLED';

export type EbaySubscriptionPayloadDetail = {
  deliveryProtocol: EbayDeliveryProtocol;
  format: EbayFormatType;
  schemaVersion: string;
};

export type EbaySubscriptionPayload = {
  destinationId: string;
  payload: EbaySubscriptionPayloadDetail;
  status: EbaySubscriptionStatus;
  topicId: string;
};

export type EbaySubscription = EbaySubscriptionPayload & {
  creationDate?: string;
  filterId?: string;
  subscriptionId: string;
};

export type EbaySubscriptionsListResponse = {
  total: number;
  subscriptions: EbaySubscription[];
  href?: string;
  next?: string;
  limit?: number;
};

export type EbaySubscriptionFilterStatus = 'DISABLED' | 'ENABLED' | 'PENDING';

export type EbaySubscriptionFilterPayload = {
  filterSchema: Record<string, unknown>;
};

export type EbaySubscriptionFilter = EbaySubscriptionFilterPayload & {
  creationDate?: string;
  filterId: string;
  filterStatus: EbaySubscriptionFilterStatus;
  subscriptionId: string;
};

export type EbayPhoneNumber = {
  phoneNumber?: string | null;
};

export type EbayAddress = {
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  countryCode?: string | null;
  county?: string | null;
  postalCode?: string | null;
  stateOrProvince?: string | null;
};

export type EbayExtendedContact = {
  companyName?: string | null;
  contactAddress?: EbayAddress | null;
  email?: string | null;
  fullName?: string | null;
  primaryPhone?: EbayPhoneNumber | null;
};

export type EbayBuyer = {
  username?: string | null;
  buyerRegistrationAddress?: EbayExtendedContact | null;
};

export type EbayAmount = {
  currency?: string | null;
  value?: string | null;
};

export type EbayOrderLineItem = {
  lineItemId?: string | null;
  listingId?: string | null;
  legacyItemId?: string | null;
  quantity?: number | null;
  sku?: string | null;
  title?: string | null;
  total?: EbayAmount | null;
};

export type EbayShippingStep = {
  shipTo?: EbayExtendedContact | null;
};

export type EbayFulfillmentStartInstruction = {
  shippingStep?: EbayShippingStep | null;
};

export type EbayPayment = {
  paymentMethod?: string | null;
  paymentReferenceId?: string | null;
  paymentStatus?: string | null;
};

export type EbayPaymentSummary = {
  totalDueSeller?: EbayAmount | null;
  refunds?: EbayAmount[] | null;
  payments?: EbayPayment[] | null;
};

export type EbayOrder = {
  orderId: string;
  buyer?: EbayBuyer | null;
  creationDate?: string | null;
  lastModifiedDate?: string | null;
  lineItems?: EbayOrderLineItem[] | null;
  orderFulfillmentStatus?: string | null;
  orderPaymentStatus?: string | null;
  paymentSummary?: EbayPaymentSummary | null;
  pricingSummary?: {
    priceSubtotal?: EbayAmount | null;
    deliveryCost?: EbayAmount | null;
    total?: EbayAmount | null;
  } | null;
  salesRecordReference?: string | null;
  fulfillmentStartInstructions?: EbayFulfillmentStartInstruction[] | null;
};

export type EbayMessageConversationType = 'FROM_MEMBERS' | 'FROM_EBAY';

export type EbayMessageConversationStatus = 'ACTIVE' | 'ARCHIVE' | 'DELETED' | 'READ' | 'UNREAD' | string;

export type EbayMessageReferenceType = 'LISTING';

export type EbayMessageReference = {
  referenceId: string;
  referenceType: EbayMessageReferenceType;
};

export type EbayMessageMediaType = 'IMAGE' | 'PDF' | 'DOC' | 'TXT';

export type EbayMessageMedia = {
  mediaName: string;
  mediaType: EbayMessageMediaType;
  mediaUrl: string;
};

export type EbayMessageConversationSummary = {
  conversationId: string;
  conversationStatus?: EbayMessageConversationStatus;
  conversationType?: EbayMessageConversationType;
  conversationTitle?: string;
  createdDate?: string;
  lastMessageDate?: string;
  otherPartyUsername?: string;
  read?: boolean;
  reference?: EbayMessageReference | null;
};

export type EbayMessageDetail = {
  createdDate?: string;
  messageBody?: string;
  messageId?: string;
  messageMedia?: EbayMessageMedia[];
  readStatus?: boolean;
  recipientUserName?: string;
  senderUserName?: string;
  subject?: string;
};

export type EbayMessageConversationsListResponse = {
  conversations?: EbayMessageConversationSummary[];
  href?: string;
  limit?: number;
  next?: string;
  offset?: number;
  prev?: string;
  total?: number;
};

export type EbayMessageConversationResponse = {
  conversationId?: string;
  conversationStatus?: EbayMessageConversationStatus;
  conversationTitle?: string;
  conversationType?: EbayMessageConversationType;
  href?: string;
  limit?: number;
  messages?: EbayMessageDetail[];
  next?: string;
  offset?: number;
  prev?: string;
  total?: number;
};

export type EbaySendMessageRequest = {
  conversationId?: string;
  emailCopyToSender?: boolean;
  messageMedia?: EbayMessageMedia[];
  messageText: string;
  otherPartyUsername?: string;
  reference?: EbayMessageReference;
};

export type EbaySendMessageResponse = {
  createdDate: string;
  messageBody: string;
  messageId: string;
  messageMedia?: EbayMessageMedia[];
  readStatus: boolean;
  recipientUserName: string;
  senderUserName: string;
  subject?: string;
};
