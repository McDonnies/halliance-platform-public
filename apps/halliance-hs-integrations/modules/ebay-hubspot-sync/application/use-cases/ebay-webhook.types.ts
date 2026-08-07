export type EbayOrderLineItem = {
  orderLineItemId: string;
  listingId: string;
  quantity: number;
};

export type EbayOrderConfirmationOrder = {
  orderId: string;
  orderLineItems: EbayOrderLineItem[];
};

export type EbayNewMessageNotificationData = {
  messageId?: string;
  conversationId?: string;
  conversationType?: string;
  messageBody?: string;
  senderUsername?: string;
  senderUserName?: string;
  recipientUsername?: string;
  recipientUserName?: string;
  subject?: string;
  readStatus?: boolean;
  createdDate?: string;
  messageMedia?: Array<{
    mediaName?: string;
    mediaUrl?: string;
    mediaType?: string;
  }>;
  [key: string]: unknown;
};

export type EbayWebhookPayload = {
  metadata?: {
    topic?: string;
    schemaVersion?: string;
    deprecated?: boolean;
    [key: string]: unknown;
  };
  notification?: {
    notificationId?: string;
    eventDate?: string;
    publishDate?: string;
    publishAttemptCount?: number;
    data?: {
      order?: EbayOrderConfirmationOrder;
      [key: string]: unknown;
    };
    [key: string]: unknown;
  };
  [key: string]: unknown;
};

export type EbayWebhookContext = {
  accountId?: string | null;
};
