import { HubSpotClient } from '@halliance/api-clients';
import { logger } from '@config/logger';
import type { NormalizedInstagramEvent } from './instagram-webhook-events';
import {
  buildContactPropertyNames,
  buildBusinessLabel,
  buildContactCompany,
  contactBusinessIdProperty,
  contactBusinessUsernameProperty,
  contactProfileUrlProperty,
  contactSenderIdProperty,
  contactSourceKeyProperty,
  contactUsernameProperty,
  extractEmail,
  extractPhone,
  formatSenderName,
  getProfileUrl,
  isUsefulInstagramUsername,
  readProperty,
  setProperty,
  type ContactResolution,
  type InstagramContactIdentity,
} from './instagram-hubspot.shared';

function mergeIdentityFromContact(
  identity: InstagramContactIdentity,
  contactProperties: Record<string, string | null | undefined>,
): InstagramContactIdentity {
  const contactUsername = readProperty(contactProperties, contactUsernameProperty);
  const contactDisplayName = readProperty(contactProperties, 'lastname');
  const contactBusinessId = readProperty(contactProperties, contactBusinessIdProperty);
  const rawContactBusinessUsername = readProperty(contactProperties, contactBusinessUsernameProperty);
  const contactProfileUrl = readProperty(contactProperties, contactProfileUrlProperty);
  const username = identity.username || contactUsername;
  const displayName = identity.displayName || contactDisplayName;
  const businessId = identity.businessId || contactBusinessId;
  const contactBusinessUsername = isUsefulInstagramUsername(rawContactBusinessUsername, businessId)
    ? rawContactBusinessUsername
    : '';
  const businessUsername = identity.businessUsername || contactBusinessUsername;
  const businessName = identity.businessName;
  const businessLabel = identity.businessLabel || buildBusinessLabel(businessUsername, businessName, businessId);
  const profileUrl = identity.profileUrl || contactProfileUrl || getProfileUrl(username);

  return {
    ...identity,
    username,
    usernameSource: identity.username ? identity.usernameSource : contactUsername ? 'hubspot_contact' : 'none',
    displayName,
    displayNameSource: identity.displayName ? identity.displayNameSource : contactDisplayName ? 'hubspot_contact' : 'none',
    businessId,
    businessIdSource: identity.businessId ? identity.businessIdSource : contactBusinessId ? 'hubspot_contact' : 'none',
    businessUsername,
    businessUsernameSource: identity.businessUsername ? identity.businessUsernameSource : contactBusinessUsername ? 'hubspot_contact' : 'none',
    businessName,
    businessNameSource: identity.businessNameSource,
    businessLabel,
    businessLabelSource: identity.businessLabel
      ? identity.businessLabelSource
      : contactBusinessUsername
        ? 'hubspot_contact_username'
        : businessId
          ? identity.businessIdSource
          : 'none',
    profileUrl,
    profileUrlSource: identity.profileUrl ? identity.profileUrlSource : contactProfileUrl ? 'hubspot_contact' : profileUrl ? 'username' : 'none',
  };
}

export class SyncInstagramContactUseCase {
  constructor(private readonly hubspotClient: HubSpotClient) {}

  async execute(event: NormalizedInstagramEvent, identity: InstagramContactIdentity): Promise<ContactResolution> {
    const existing = await this.hubspotClient.searchContactsByProperty(
      contactSourceKeyProperty,
      identity.sourceKey,
      buildContactPropertyNames(),
    );

    if (!existing.ok) {
      throw new Error(existing.error);
    }

    const existingContact = existing.data.results[0];

    if (existingContact?.id) {
      const mergedIdentity = mergeIdentityFromContact(
        identity,
        existingContact.properties as Record<string, string | null | undefined>,
      );

      logger.info(
        {
          contactId: existingContact.id,
          senderId: mergedIdentity.senderId,
          businessId: mergedIdentity.businessId,
          sourceKey: mergedIdentity.sourceKey,
          contactHadUsername: Boolean(readProperty(existingContact.properties as Record<string, string | null | undefined>, contactUsernameProperty)),
          contactHadUsefulBusinessUsername: isUsefulInstagramUsername(
            readProperty(existingContact.properties as Record<string, string | null | undefined>, contactBusinessUsernameProperty),
            mergedIdentity.businessId,
          ),
          contactHadProfileUrl: Boolean(readProperty(existingContact.properties as Record<string, string | null | undefined>, contactProfileUrlProperty)),
          resolvedUsername: mergedIdentity.username || undefined,
          resolvedUsernameSource: mergedIdentity.usernameSource,
          resolvedBusinessAccountLabel: mergedIdentity.businessLabel,
          resolvedBusinessAccountLabelSource: mergedIdentity.businessLabelSource,
          resolvedProfileUrlSource: mergedIdentity.profileUrlSource,
          hasUsername: Boolean(mergedIdentity.username),
          hasProfileUrl: Boolean(mergedIdentity.profileUrl),
        },
        'Merged Instagram identity from existing HubSpot contact',
      );

      await this.updateContactFromMessage(existingContact.id, event, mergedIdentity);
      return {
        contactId: existingContact.id,
        identity: mergedIdentity,
      };
    }

    const created = await this.hubspotClient.createContact({
      properties: this.buildContactProperties(event, identity),
    });

    if (!created.ok) {
      throw new Error(created.error);
    }

    return {
      contactId: created.data.id,
      identity,
    };
  }

  private buildContactProperties(event: NormalizedInstagramEvent, identity: InstagramContactIdentity): Record<string, string> {
    const email = extractEmail(event.text);
    const phone = extractPhone(event.text);
    const properties: Record<string, string> = {
      firstname: 'Instagram',
      lastname: formatSenderName(identity),
      company: buildContactCompany(identity),
      [contactSourceKeyProperty]: identity.sourceKey,
    };

    setProperty(properties, contactUsernameProperty, identity.username);
    setProperty(properties, contactSenderIdProperty, identity.senderId);
    setProperty(properties, contactBusinessIdProperty, identity.businessId);
    setProperty(properties, contactBusinessUsernameProperty, identity.businessUsername);
    setProperty(properties, contactProfileUrlProperty, identity.profileUrl);

    if (email) {
      properties.email = email;
    }

    if (phone) {
      properties.phone = phone;
    }

    return properties;
  }

  private async updateContactFromMessage(
    contactId: string,
    event: NormalizedInstagramEvent,
    identity: InstagramContactIdentity,
  ): Promise<void> {
    const email = extractEmail(event.text);
    const phone = extractPhone(event.text);
    const properties: Record<string, string> = {
      firstname: 'Instagram',
      lastname: formatSenderName(identity),
      company: buildContactCompany(identity),
    };

    setProperty(properties, contactUsernameProperty, identity.username);
    setProperty(properties, contactSenderIdProperty, identity.senderId);
    setProperty(properties, contactBusinessIdProperty, identity.businessId);
    setProperty(properties, contactBusinessUsernameProperty, identity.businessUsername);
    setProperty(properties, contactProfileUrlProperty, identity.profileUrl);

    if (email) {
      properties.email = email;
    }

    if (phone) {
      properties.phone = phone;
    }

    const updated = await this.hubspotClient.updateContact(contactId, properties);

    if (!updated.ok) {
      throw new Error(updated.error);
    }
  }
}
