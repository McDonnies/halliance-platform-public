import type { InstagramBusinessWebhookConfig } from '../../infrastructure/webhooks/instagram.webhook.config';
import type { NormalizedInstagramEvent } from './instagram-webhook-events';

export type HubSpotSyncResult = {
  eventId: string;
  eventType: string;
  skipped: boolean;
  reason?: string;
  hubspotContactId?: string;
  hubspotDealId?: string;
  hubspotNoteId?: string;
  error?: string;
};

export type InstagramContactIdentity = {
  sourceKey: string;
  username: string;
  usernameSource: string;
  displayName: string;
  displayNameSource: string;
  senderId: string;
  businessId: string;
  businessIdSource: string;
  businessUsername: string;
  businessUsernameSource: string;
  businessName: string;
  businessNameSource: string;
  businessLabel: string;
  businessLabelSource: string;
  profileUrl: string;
  profileUrlSource: string;
};

export type ContactResolution = {
  contactId: string;
  identity: InstagramContactIdentity;
};

export type SyncInstagramEventInput = {
  event: NormalizedInstagramEvent;
  config: InstagramBusinessWebhookConfig;
};

export const contactSourceKeyProperty = 'instagram_source_key';
export const contactUsernameProperty = 'instagram_username';
export const contactSenderIdProperty = 'instagram_sender_id';
export const contactBusinessIdProperty = 'instagram_business_id';
export const contactBusinessUsernameProperty = '';
export const contactProfileUrlProperty = '';
export const noteToDealAssociationTypeId = 214;

export function buildContactPropertyNames(): string[] {
  return [
    'firstname',
    'lastname',
    'email',
    'phone',
    contactSourceKeyProperty,
    contactUsernameProperty,
    contactSenderIdProperty,
    contactBusinessIdProperty,
    ...(contactBusinessUsernameProperty ? [contactBusinessUsernameProperty] : []),
    ...(contactProfileUrlProperty ? [contactProfileUrlProperty] : []),
  ];
}

export function buildSourceKey(event: NormalizedInstagramEvent, config: InstagramBusinessWebhookConfig): string {
  const businessId = config.businessInstagramId || event.businessId || 'unknown_business';

  return `instagram:${businessId}:${event.senderId || 'unknown_sender'}`;
}

export function getProfileUrl(username: string): string {
  return username ? `https://instagram.com/${username.replace(/^@/, '')}` : '';
}

export function readProperty(properties: Record<string, string | null | undefined>, propertyName: string): string {
  return propertyName ? properties[propertyName] || '' : '';
}

export function setProperty(properties: Record<string, string>, propertyName: string, value: string | undefined): void {
  if (propertyName && value) {
    properties[propertyName] = value;
  }
}

export function buildInstagramHandle(username: string): string {
  const cleanUsername = username.replace(/^@/, '');
  return cleanUsername ? `@${cleanUsername}` : '';
}

export function isUsefulInstagramUsername(username: string, relatedId = ''): boolean {
  return Boolean(username) && username !== relatedId && !/^\d+$/.test(username);
}

export function formatSender(identity: InstagramContactIdentity): string {
  if (identity.username) {
    return buildInstagramHandle(identity.username);
  }

  return identity.displayName || identity.senderId || 'unknown';
}

export function formatSenderName(identity: InstagramContactIdentity): string {
  return identity.username || identity.displayName || identity.senderId || 'unknown';
}

export function formatBusiness(identity: InstagramContactIdentity): string {
  return identity.businessLabel || identity.businessId || 'unknown';
}

export function buildBusinessLabel(username: string, name: string, businessId: string): string {
  return buildInstagramHandle(username) || name || businessId || '';
}

export function buildContactCompany(identity: InstagramContactIdentity): string {
  const business = formatBusiness(identity);
  return business && business !== 'unknown' ? `Instagram: ${business}` : 'Instagram';
}

export function buildDealName(config: InstagramBusinessWebhookConfig, identity: InstagramContactIdentity): string {
  return `Instagram DM | ${formatSenderName(identity)}`;
}

export function buildDealDescription(event: NormalizedInstagramEvent, identity: InstagramContactIdentity): string {
  return [
    'Instagram Direct conversation',
    `Business account: ${formatBusiness(identity)}`,
    `Customer: ${formatSender(identity)}`,
    `Customer profile: ${identity.profileUrl || ''}`,
    `Last message time: ${event.timestamp || ''}`,
    `Last message: ${event.text || ''}`,
    '',
    'Technical routing',
    `Instagram sender ID: ${identity.senderId}`,
    `Business Instagram ID: ${identity.businessId || ''}`,
    `Meta message ID: ${event.eventId}`,
    `Source key: ${identity.sourceKey}`,
  ].join('\n');
}

export function buildNoteBody(event: NormalizedInstagramEvent, identity: InstagramContactIdentity): string {
  const attachmentBlock = event.attachmentUrls.length > 0
    ? `\nAttachments:\n${event.attachmentUrls.map((url) => `- ${url}`).join('\n')}`
    : '';

  return [
    'Instagram Direct message',
    `From: ${formatSender(identity)}`,
    ...(identity.profileUrl ? [`Profile: ${identity.profileUrl}`] : []),
    `To: ${formatBusiness(identity)}`,
    `Received at: ${event.timestamp || ''}`,
    '',
    event.text || '[Attachment only]',
    attachmentBlock,
  ].join('\n');
}

export function extractEmail(text: string): string {
  return text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] || '';
}

export function extractPhone(text: string): string {
  return text.match(/(?:\+?\d[\s().-]*){8,}\d/)?.[0]?.trim() || '';
}
