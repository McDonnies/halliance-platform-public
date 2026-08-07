export type HubSpotEbayWebhookDeliveryIdentifier = {
  type?: string;
  value?: string;
};

export type HubSpotEbayWebhookParticipant = {
  actorId?: string;
  deliveryIdentifier?: HubSpotEbayWebhookDeliveryIdentifier;
};

export type HubSpotEbayWebhookMessage = {
  id?: string;
  conversationsThreadId?: string;
  createdAt?: string;
  updatedAt?: string;
  createdBy?: string;
  senders?: HubSpotEbayWebhookParticipant[];
  recipients?: HubSpotEbayWebhookParticipant[];
  text?: string;
  richText?: string;
  direction?: string;
  channelId?: string;
  channelAccountId?: string;
  type?: string;
  attachments?: Array<Record<string, unknown>>;
};

export type HubSpotEbayOutgoingMessageWebhookPayload = {
  type?: string;
  portalId?: string;
  channelId?: string;
  eventTimestamp?: string;
  eventId?: string;
  channelIntegrationThreadIds?: string[];
  message?: HubSpotEbayWebhookMessage;
};
