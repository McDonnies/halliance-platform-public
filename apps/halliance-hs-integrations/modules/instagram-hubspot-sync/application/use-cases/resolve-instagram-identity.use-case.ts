import { MetaClient } from '@halliance/api-clients';
import { logger } from '@config/logger';
import type { InstagramBusinessWebhookConfig } from '../../infrastructure/webhooks/instagram.webhook.config';
import type { NormalizedInstagramEvent } from './instagram-webhook-events';
import {
  buildBusinessLabel,
  buildSourceKey,
  getProfileUrl,
  type InstagramContactIdentity,
} from './instagram-hubspot.shared';

export class ResolveInstagramIdentityUseCase {
  private readonly businessProfileCache = new Map<string, { username: string; name: string }>();

  constructor(private readonly metaClient: MetaClient) {}

  async execute(
    event: NormalizedInstagramEvent,
    config: InstagramBusinessWebhookConfig,
  ): Promise<InstagramContactIdentity> {
    let username = event.username;
    let usernameSource = username ? 'webhook_payload' : 'none';
    let displayName = event.senderName;
    let displayNameSource = displayName ? 'webhook_payload' : 'none';
    let profileLookupResult: 'skipped' | 'ok' | 'failed' = 'skipped';
    let profileLookupSkipReason = '';
    let profileLookupError = '';
    let profileLookupStatus: number | undefined;
    let profileReturnedFields: string[] = [];
    let profileReturnedId = '';

    if (username) {
      profileLookupSkipReason = 'webhook_payload_already_has_username';
    } else if (!config.pageAccessToken) {
      profileLookupSkipReason = 'page_access_token_missing';
    } else if (!event.senderId) {
      profileLookupSkipReason = 'sender_id_missing';
    }

    if (!username && config.pageAccessToken && event.senderId) {
      const profile = await this.metaClient.getInstagramUserProfile(event.senderId, config.pageAccessToken);
      profileLookupStatus = profile.status;

      if (profile.ok) {
        profileLookupResult = 'ok';
        profileReturnedFields = Object.keys(profile.data);
        profileReturnedId = profile.data.id || '';

        if (profile.data.username) {
          username = profile.data.username;
          usernameSource = 'meta_profile';
        }

        if (profile.data.name) {
          displayName = profile.data.name;
          displayNameSource = 'meta_profile';
        }
      } else {
        profileLookupResult = 'failed';
        profileLookupError = profile.error;
      }
    }

    const businessId = config.businessInstagramId || event.businessId;
    const businessIdSource = config.businessInstagramId ? 'env_meta_ig_user_id' : event.businessId ? 'webhook_recipient_id' : 'none';
    let businessUsername = config.businessInstagramUsername || '';
    let businessUsernameSource = businessUsername ? 'env_meta_ig_username' : 'none';
    let businessName = '';
    let businessNameSource = 'none';
    let businessLookupResult: 'skipped' | 'cached' | 'ok' | 'failed' = 'skipped';
    let businessLookupSkipReason = '';
    let businessLookupError = '';
    let businessLookupStatus: number | undefined;
    let businessReturnedFields: string[] = [];
    let businessReturnedId = '';

    const businessCacheKey = businessId ? `${config.businessKey}:${businessId}` : '';
    const cachedBusinessProfile = businessCacheKey ? this.businessProfileCache.get(businessCacheKey) : undefined;

    if (!businessUsername && cachedBusinessProfile) {
      businessLookupResult = 'cached';
      businessUsername = cachedBusinessProfile.username;
      businessUsernameSource = businessUsername ? 'meta_business_profile_cache' : businessUsernameSource;
      businessName = cachedBusinessProfile.name;
      businessNameSource = businessName ? 'meta_business_profile_cache' : businessNameSource;
    }

    if (businessLookupResult === 'cached') {
      businessLookupSkipReason = 'meta_business_profile_cache';
    } else if (config.businessInstagramUsername) {
      businessLookupSkipReason = 'env_meta_ig_username_configured';
    } else if (!config.pageAccessToken) {
      businessLookupSkipReason = 'page_access_token_missing';
    } else if (!businessId) {
      businessLookupSkipReason = 'business_id_missing';
    }

    if (businessLookupResult !== 'cached' && !businessUsername && config.pageAccessToken && businessId) {
      const businessProfile = await this.metaClient.getInstagramBusinessAccountProfile(businessId, config.pageAccessToken);
      businessLookupStatus = businessProfile.status;

      if (businessProfile.ok) {
        businessLookupResult = 'ok';
        businessReturnedFields = Object.keys(businessProfile.data);
        businessReturnedId = businessProfile.data.id || '';

        if (businessProfile.data.username) {
          businessUsername = businessProfile.data.username;
          businessUsernameSource = 'meta_business_profile';
        }

        if (businessProfile.data.name) {
          businessName = businessProfile.data.name;
          businessNameSource = 'meta_business_profile';
        }

        if (businessCacheKey) {
          this.businessProfileCache.set(businessCacheKey, {
            username: businessUsername,
            name: businessName,
          });
        }
      } else {
        businessLookupResult = 'failed';
        businessLookupError = businessProfile.error;
      }
    }

    const businessLabel = buildBusinessLabel(businessUsername, businessName, businessId || config.businessKey);
    const businessLabelSource = businessUsername
      ? businessUsernameSource
      : businessName
        ? businessNameSource
        : businessId
          ? businessIdSource
          : config.businessKey
            ? 'business_key'
            : 'none';
    const profileUrl = getProfileUrl(username);
    const profileUrlSource = profileUrl ? usernameSource : 'none';
    const sourceKey = buildSourceKey(event, config);

    logger.info(
      {
        eventId: event.eventId,
        senderId: event.senderId,
        sourceKey,
        businessId,
        businessIdSource,
        businessAccountLabel: businessLabel,
        businessAccountLabelSource: businessLabelSource,
        businessKey: config.businessKey,
        pageAccessTokenConfigured: Boolean(config.pageAccessToken),
        webhookPayloadHasUsername: Boolean(event.username),
        webhookPayloadHasSenderName: Boolean(event.senderName),
        profileLookupResult,
        profileLookupSkipReason: profileLookupSkipReason || undefined,
        profileLookupStatus,
        profileLookupError: profileLookupError || undefined,
        profileReturnedFields,
        profileReturnedId: profileReturnedId || undefined,
        profileReturnedIdMatchesSender: profileReturnedId ? profileReturnedId === event.senderId : undefined,
        profileReturnedUsername: Boolean(profileReturnedFields.includes('username')),
        profileReturnedName: Boolean(profileReturnedFields.includes('name')),
        businessLookupResult,
        businessLookupSkipReason: businessLookupSkipReason || undefined,
        businessLookupStatus,
        businessLookupError: businessLookupError || undefined,
        businessReturnedFields,
        businessReturnedId: businessReturnedId || undefined,
        businessReturnedIdMatchesBusinessId: businessReturnedId ? businessReturnedId === businessId : undefined,
        businessReturnedUsername: Boolean(businessReturnedFields.includes('username')),
        businessReturnedName: Boolean(businessReturnedFields.includes('name')),
        resolvedBusinessUsernameSource: businessUsernameSource,
        resolvedBusinessNameSource: businessNameSource,
        resolvedUsername: username || undefined,
        resolvedUsernameSource: usernameSource,
        resolvedDisplayNameSource: displayNameSource,
        resolvedProfileUrlSource: profileUrlSource,
        hasUsername: Boolean(username),
        hasDisplayName: Boolean(displayName),
        hasProfileUrl: Boolean(profileUrl),
      },
      'Resolved Instagram contact identity',
    );

    return {
      sourceKey,
      username,
      usernameSource,
      displayName,
      displayNameSource,
      senderId: event.senderId,
      businessId,
      businessIdSource,
      businessUsername,
      businessUsernameSource,
      businessName,
      businessNameSource,
      businessLabel,
      businessLabelSource,
      profileUrl,
      profileUrlSource,
    };
  }
}
