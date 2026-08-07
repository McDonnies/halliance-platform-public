import type { EbayMessageConversationSummary } from '@halliance/api-clients';
import { HubSpotPublicClient } from '@halliance/api-clients';
import { hubspotLogger, integrationLogger } from '@config/logger';
import { EbayAccountRegistry } from '@shared/infrastructure/ebay/ebay-account-registry';
import type {
  HubSpotEbayOutgoingMessageWebhookPayload,
  HubSpotEbayWebhookParticipant,
} from './hubspot-ebay-webhook.types';

type ResolvedHubSpotOutgoingMessage = {
  eventId: string | null;
  channelId: string | null;
  channelAccountId: string | null;
  hubspotMessageId: string;
  hubspotThreadId: string | null;
  integrationThreadId: string | null;
  text: string;
  recipientEmail: string;
  senderDeliveryIdentifier: string | null;
};

type HubSpotResolvedContact = {
  id: string;
  email: string;
  ebayUserId: string;
};

export class SendHubSpotMessageToEbayUseCase {
  constructor(
    private readonly hubspotClient: HubSpotPublicClient,
    private readonly ebayAccountRegistry: EbayAccountRegistry,
  ) {}

  async execute(payload: HubSpotEbayOutgoingMessageWebhookPayload): Promise<void> {
    const eventType = this.normalizeValue(payload.type);

    integrationLogger.info(
      {
        eventId: this.normalizeValue(payload.eventId),
        eventType,
        channelId: this.normalizeValue(payload.channelId ?? payload.message?.channelId),
        channelAccountId: this.normalizeValue(payload.message?.channelAccountId),
        hubspotMessageId: this.normalizeValue(payload.message?.id),
        hubspotThreadId: this.normalizeValue(payload.message?.conversationsThreadId),
        direction: this.normalizeValue(payload.message?.direction),
        recipientCount: payload.message?.recipients?.length ?? 0,
        senderCount: payload.message?.senders?.length ?? 0,
        integrationThreadIds: payload.channelIntegrationThreadIds ?? [],
      },
      'Received HubSpot eBay webhook payload',
    );

    if (eventType !== 'OUTGOING_CHANNEL_MESSAGE_CREATED') {
      integrationLogger.info({ type: eventType, eventId: payload.eventId }, 'Ignoring unsupported HubSpot eBay webhook event');
      return;
    }

    const message = this.extractMessage(payload);

    integrationLogger.info(
      {
        eventId: message.eventId,
        channelId: message.channelId,
        channelAccountId: message.channelAccountId,
        hubspotMessageId: message.hubspotMessageId,
        hubspotThreadId: message.hubspotThreadId,
        integrationThreadId: message.integrationThreadId,
        recipientEmail: message.recipientEmail,
        senderDeliveryIdentifier: message.senderDeliveryIdentifier,
      },
      'Starting HubSpot -> eBay outgoing message processing',
    );

    const contact = await this.findContactByEmail(message.recipientEmail);
    const ebayAccount = this.ebayAccountRegistry.resolveById(message.senderDeliveryIdentifier);

    if (!ebayAccount) {
      throw new Error(
        `No configured eBay account matched outgoing HubSpot sender delivery identifier ${message.senderDeliveryIdentifier ?? '<missing>'}`,
      );
    }

    const ebayMessageClient = this.ebayAccountRegistry.createMessageClient(ebayAccount);
    integrationLogger.info(
      {
        hubspotMessageId: message.hubspotMessageId,
        ebayAccountId: ebayAccount.id,
      },
      'Resolved eBay account for outgoing HubSpot message',
    );
    const conversationId = await this.resolveLatestConversationId(ebayMessageClient, contact.ebayUserId);

    const sendMessageResult = await ebayMessageClient.sendMessage({
      conversationId,
      messageText: message.text,
    });
    if (!sendMessageResult.ok) {
      throw new Error(`Failed to send HubSpot message ${message.hubspotMessageId} to eBay: ${sendMessageResult.error}`);
    }

    integrationLogger.info(
      {
        eventId: message.eventId,
        channelId: message.channelId,
        channelAccountId: message.channelAccountId,
        hubspotMessageId: message.hubspotMessageId,
        hubspotThreadId: message.hubspotThreadId,
        integrationThreadId: message.integrationThreadId,
        recipientEmail: message.recipientEmail,
        ebayUserId: contact.ebayUserId,
        ebayConversationId: conversationId,
        ebayMessageId: sendMessageResult.data.messageId,
        sellerAccountId: ebayAccount.id,
      },
      'Completed HubSpot -> eBay outgoing message processing',
    );
  }

  private extractMessage(payload: HubSpotEbayOutgoingMessageWebhookPayload): ResolvedHubSpotOutgoingMessage {
    const hubspotMessageId = this.normalizeValue(payload.message?.id);
    const text = this.normalizeValue(payload.message?.text);
    const recipientEmail = this.getEmailRecipient(payload.message?.recipients ?? []);

    if (!hubspotMessageId) {
      throw new Error('HubSpot eBay webhook does not contain message.id');
    }

    if (!text) {
      throw new Error(`HubSpot eBay webhook ${hubspotMessageId} does not contain message.text`);
    }

    if (!recipientEmail) {
      throw new Error(`HubSpot eBay webhook ${hubspotMessageId} does not contain recipient HS_EMAIL_ADDRESS`);
    }

    if (Array.isArray(payload.message?.attachments) && payload.message.attachments.length > 0) {
      integrationLogger.warn(
        { hubspotMessageId, attachmentCount: payload.message.attachments.length },
        'HubSpot eBay outgoing message contains attachments, but attachment forwarding is not implemented',
      );
    }

    return {
      eventId: this.normalizeValue(payload.eventId),
      channelId: this.normalizeValue(payload.channelId ?? payload.message?.channelId),
      channelAccountId: this.normalizeValue(payload.message?.channelAccountId),
      hubspotMessageId,
      hubspotThreadId: this.normalizeValue(payload.message?.conversationsThreadId),
      integrationThreadId: this.normalizeValue(payload.channelIntegrationThreadIds?.[0]),
      text,
      recipientEmail,
      senderDeliveryIdentifier: this.getSenderDeliveryIdentifier(payload.message?.senders ?? []),
    };
  }

  private async findContactByEmail(email: string): Promise<HubSpotResolvedContact> {
    hubspotLogger.info({ email }, 'Searching HubSpot contact by email for eBay outgoing message');
    const contactResult = await this.hubspotClient.searchContactByProperty('email', email);
    if (!contactResult.ok) {
      throw new Error(`Failed to search HubSpot contact by email ${email}: ${contactResult.error}`);
    }

    const contact = contactResult.data.results[0];
    if (!contact) {
      throw new Error(`No HubSpot contact found for email ${email}`);
    }

    const ebayUserId = this.normalizeValue(contact.properties.ebay_user_id);
    if (!ebayUserId) {
      throw new Error(`HubSpot contact ${contact.id} does not contain ebay_user_id`);
    }

    hubspotLogger.info(
      {
        contactId: contact.id,
        email,
        ebayUserId,
      },
      'Resolved HubSpot contact for eBay outgoing message',
    );

    return {
      id: contact.id,
      email,
      ebayUserId,
    };
  }

  private async resolveLatestConversationId(
    ebayMessageClient: ReturnType<EbayAccountRegistry['createMessageClient']>,
    ebayUserId: string,
  ): Promise<string> {
    integrationLogger.info({ ebayUserId }, 'Loading eBay conversations for outgoing message');
    const conversationsResult = await ebayMessageClient.getConversations({
      conversationType: 'FROM_MEMBERS',
      otherPartyUsername: ebayUserId,
      limit: 50,
      offset: 0,
    });
    if (!conversationsResult.ok) {
      throw new Error(`Failed to load eBay conversations for ${ebayUserId}: ${conversationsResult.error}`);
    }

    const sortedConversations = (conversationsResult.data.conversations ?? [])
      .filter((conversation) => this.normalizeValue(conversation.conversationId))
      .sort((left, right) => this.getConversationTimestamp(right) - this.getConversationTimestamp(left));

    const latestConversation = sortedConversations[0];

    const conversationId = this.normalizeValue(latestConversation?.conversationId);
    if (!conversationId) {
      throw new Error(`No eBay conversation found for user ${ebayUserId}`);
    }

    integrationLogger.info(
      {
        ebayUserId,
        totalConversations: conversationsResult.data.total ?? sortedConversations.length,
        latestConversationId: conversationId,
        latestConversationTitle: this.normalizeValue(latestConversation?.conversationTitle),
        latestConversationStatus: this.normalizeValue(latestConversation?.conversationStatus),
        latestConversationLastMessageDate: this.normalizeValue(latestConversation?.lastMessageDate ?? latestConversation?.createdDate),
      },
      'Resolved latest eBay conversation for outgoing message',
    );

    return conversationId;
  }

  private getConversationTimestamp(conversation: EbayMessageConversationSummary): number {
    const value = conversation.lastMessageDate ?? conversation.createdDate;
    const timestamp = value ? Date.parse(value) : Number.NaN;
    return Number.isFinite(timestamp) ? timestamp : 0;
  }

  private getEmailRecipient(participants: HubSpotEbayWebhookParticipant[]): string | null {
    for (const participant of participants) {
      const type = this.normalizeValue(participant.deliveryIdentifier?.type);
      const value = this.normalizeValue(participant.deliveryIdentifier?.value);

      if (type === 'HS_EMAIL_ADDRESS' && value) {
        return value;
      }
    }

    return null;
  }

  private getSenderDeliveryIdentifier(participants: HubSpotEbayWebhookParticipant[]): string | null {
    for (const participant of participants) {
      const value = this.normalizeValue(participant.deliveryIdentifier?.value);
      if (value) {
        return value;
      }
    }

    return null;
  }

  private normalizeValue(value: string | null | undefined): string | null {
    const normalized = value?.trim();
    return normalized ? normalized : null;
  }
}
