export type {
  HubSpotChannelAccountRequest,
  HubSpotChannelAccountResponse,
  HubSpotChannelAccountsListResponse,
  HubSpotChannelCapability,
  HubSpotChannelMessageResponse,
  HubSpotChannelResponse,
  HubSpotChannelsListResponse,
  HubSpotCreateChannelRequest,
  HubSpotDeliveryIdentifier,
  HubSpotInboxResponse,
  HubSpotSendMessageRequest,
  HubSpotUpdateChannelRequest,
} from '@halliance/api-clients';

export type HubSpotChannelsCliConfig = {
  channelId: string;
  channelAccountId: string;
};
