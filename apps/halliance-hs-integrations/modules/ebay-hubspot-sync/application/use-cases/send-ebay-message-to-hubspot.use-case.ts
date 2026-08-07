import { HubSpotPublicClient } from '@halliance/api-clients';
import { hubspotLogger, integrationLogger } from '@config/logger';
import { EbayAccountRegistry } from '@shared/infrastructure/ebay/ebay-account-registry';
import type { EbayNewMessageNotificationData, EbayWebhookContext, EbayWebhookPayload } from './ebay-webhook.types';

type ResolvedEbayMessage = {
  messageId: string;
  conversationId: string | null;
  messageText: string;
  senderName: string;
  senderUserId: string;
  recipientUserId: string | null;
  subject: string | null;
  createdDate: string | null;
};

type HubSpotContactIdentity = {
  id: string;
  email: string;
};

type HubSpotChannelAccountTarget = {
  channelAccountId: string;
  recipientDeliveryId: string;
};

const EBAY_EMAIL_DOMAIN = 'ebay-mail.halliance.com';

export class SendEbayMessageToHubspotUseCase {
  constructor(
    private readonly hubspotClient: HubSpotPublicClient,
    private readonly ebayAccountRegistry: EbayAccountRegistry,
  ) {}

  async execute(payload: EbayWebhookPayload, context: EbayWebhookContext = {}): Promise<void> {
    const message = this.extractMessage(payload);

    integrationLogger.info(
      {
        accountId: context.accountId ?? null,
        topic: payload.metadata?.topic,
        schemaVersion: payload.metadata?.schemaVersion,
        notificationId: payload.notification?.notificationId,
        messageId: message.messageId,
        conversationId: message.conversationId,
        senderUserId: message.senderUserId,
        recipientUserId: message.recipientUserId,
        subject: message.subject,
        createdDate: message.createdDate,
      },
      'Starting eBay NEW_MESSAGE processing',
    );

    const contact = await this.getOrCreateContact(message, context.accountId);
    const channelId = this.requireEnv('HUBSPOT_EBAY_CHANNEL_ID');
    const targetChannelAccount = await this.resolveTargetChannelAccount(channelId, message, context.accountId);

    hubspotLogger.info(
      {
        channelId,
        accountId: context.accountId ?? null,
        channelAccountId: targetChannelAccount.channelAccountId,
        messageId: message.messageId,
        senderUserId: message.senderUserId,
        recipientUserId: message.recipientUserId,
        recipientDeliveryId: targetChannelAccount.recipientDeliveryId,
        subject: message.subject,
      },
      'Sending eBay message to HubSpot custom channel',
    );

    const sendMessageResult = await this.hubspotClient.sendMessage(channelId, {
      channelAccountId: targetChannelAccount.channelAccountId,
      messageDirection: 'INCOMING',
      text: message.messageText,
      senders: [
        {
          deliveryIdentifier: {
            type: 'HS_EMAIL_ADDRESS',
            value: contact.email,
          },
          name: message.senderName,
        },
      ],
      recipients: [
        {
          deliveryIdentifier: {
            type: 'CHANNEL_SPECIFIC_OPAQUE_ID',
            value: targetChannelAccount.recipientDeliveryId,
          },
        },
      ],
    });

    if (!sendMessageResult.ok) {
      throw new Error(`Failed to send eBay message ${message.messageId} to HubSpot: ${sendMessageResult.error}`);
    }

    integrationLogger.info(
      {
        accountId: context.accountId ?? null,
        topic: payload.metadata?.topic,
        schemaVersion: payload.metadata?.schemaVersion,
        notificationId: payload.notification?.notificationId,
        messageId: message.messageId,
        conversationId: message.conversationId,
        senderUserId: message.senderUserId,
        hubspotContactId: contact.id,
        hubspotMessageId: sendMessageResult.data.id,
      },
      'Completed eBay NEW_MESSAGE processing',
    );
  }

  private extractMessage(payload: EbayWebhookPayload): ResolvedEbayMessage {
    const rawData = payload.notification?.data as EbayNewMessageNotificationData | undefined;
    const messageId = this.normalizeValue(rawData?.messageId);
    const messageText = this.normalizeValue(rawData?.messageBody);
    const senderUserId = this.normalizeValue(rawData?.senderUsername ?? rawData?.senderUserName);
    const senderName = senderUserId;

    if (!messageId) {
      throw new Error('eBay NEW_MESSAGE webhook does not contain messageId');
    }

    if (!messageText) {
      throw new Error(`eBay NEW_MESSAGE webhook ${messageId} does not contain messageBody`);
    }

    if (!senderUserId) {
      throw new Error(`eBay NEW_MESSAGE webhook ${messageId} does not contain senderUsername`);
    }

    return {
      messageId,
      conversationId: this.normalizeValue(rawData?.conversationId),
      messageText,
      senderName: senderName ?? senderUserId,
      senderUserId,
      recipientUserId: this.normalizeValue(rawData?.recipientUsername ?? rawData?.recipientUserName),
      subject: this.normalizeValue(rawData?.subject),
      createdDate: this.normalizeValue(rawData?.createdDate),
    };
  }

  private async getOrCreateContact(
    message: ResolvedEbayMessage,
    accountId: string | null | undefined,
  ): Promise<HubSpotContactIdentity> {
    const configuredAccount = this.ebayAccountRegistry.resolveById(accountId);
    if (!configuredAccount) {
      throw new Error(`No configured eBay account matched webhook account id ${accountId ?? '<missing>'}`);
    }

    hubspotLogger.info({ ebayUserId: message.senderUserId, messageId: message.messageId }, 'Searching HubSpot contact by ebay_user_id');
    const existingContactResult = await this.hubspotClient.searchContactByProperty('ebay_user_id', message.senderUserId);
    if (!existingContactResult.ok) {
      throw new Error(`Failed to search HubSpot contact by ebay_user_id ${message.senderUserId}: ${existingContactResult.error}`);
    }

    const existingContact = existingContactResult.data.results[0];
    const generatedEmail = this.buildSyntheticEmail(message.senderUserId);

    if (existingContact) {
      const currentEmail = this.normalizeValue(existingContact.properties.email) ?? generatedEmail;

      hubspotLogger.info(
        {
          contactId: existingContact.id,
          ebayUserId: message.senderUserId,
          email: currentEmail,
        },
        'Matched existing HubSpot contact for eBay sender',
      );

      if (!this.normalizeValue(existingContact.properties.email)) {
        hubspotLogger.info(
          { contactId: existingContact.id, ebayUserId: message.senderUserId, email: generatedEmail },
          'Updating HubSpot contact with synthetic eBay email',
        );

        const updateContactResult = await this.hubspotClient.updateContact(existingContact.id, {
          email: generatedEmail,
        });
        if (!updateContactResult.ok) {
          throw new Error(`Failed to update HubSpot contact ${existingContact.id}: ${updateContactResult.error}`);
        }
      }

      return {
        id: existingContact.id,
        email: currentEmail,
      };
    }

    const createContactResult = await this.hubspotClient.createContact({
      properties: {
        ebay_user_id: message.senderUserId,
        source: this.ebayAccountRegistry.getSourceLabel(configuredAccount),
        email: generatedEmail,
        firstname: message.senderName,
      },
    });
    if (!createContactResult.ok) {
      throw new Error(`Failed to create HubSpot contact for eBay user ${message.senderUserId}: ${createContactResult.error}`);
    }

    hubspotLogger.info(
      {
        contactId: createContactResult.data.id,
        ebayUserId: message.senderUserId,
        email: generatedEmail,
      },
      'Created HubSpot contact for eBay sender',
    );

    return {
      id: createContactResult.data.id,
      email: generatedEmail,
    };
  }

  private buildSyntheticEmail(ebayUserId: string): string {
    return `${ebayUserId}@${EBAY_EMAIL_DOMAIN}`;
  }

  private async resolveTargetChannelAccount(
    channelId: string,
    message: ResolvedEbayMessage,
    accountId: string | null | undefined,
  ): Promise<HubSpotChannelAccountTarget> {
    const channelAccountsResult = await this.hubspotClient.listChannelAccounts(channelId);
    if (!channelAccountsResult.ok) {
      throw new Error(`Failed to load HubSpot channel accounts for ${channelId}: ${channelAccountsResult.error}`);
    }

    hubspotLogger.info(
      {
        channelId,
        accountId: accountId ?? null,
        totalChannelAccounts: channelAccountsResult.data.results.length,
        recipientUserId: message.recipientUserId,
      },
      'Resolving HubSpot channel account for eBay message',
    );

    const configuredAccount = this.ebayAccountRegistry.resolveById(accountId);
    if (!configuredAccount) {
      throw new Error(`No configured eBay account matched webhook account id ${accountId ?? '<missing>'}`);
    }

    const matchedConfiguredAccount = channelAccountsResult.data.results.find(
      (account) => this.normalizeValue(account.deliveryIdentifier?.value) === configuredAccount.id,
    );
    const matchedRecipientDeliveryId = this.normalizeValue(matchedConfiguredAccount?.deliveryIdentifier?.value);

    if (matchedConfiguredAccount && matchedRecipientDeliveryId) {
      hubspotLogger.info(
        {
          channelId,
          channelAccountId: matchedConfiguredAccount.id,
          recipientDeliveryId: matchedRecipientDeliveryId,
          strategy: 'webhook-account-id',
        },
        'Resolved HubSpot channel account for eBay message',
      );
      return {
        channelAccountId: matchedConfiguredAccount.id,
        recipientDeliveryId: matchedRecipientDeliveryId,
      };
    }

    throw new Error(`No HubSpot channel account matched account id ${configuredAccount.id}`);
  }

  private requireEnv(name: string): string {
    const value = this.normalizeValue(process.env[name]);
    if (!value) {
      throw new Error(`${name} is not configured`);
    }

    return value;
  }

  private normalizeValue(value: string | null | undefined): string | null {
    const normalized = value?.trim();
    return normalized ? normalized : null;
  }
}
