export type InstagramBusinessWebhookConfig = {
  businessKey: string;
  verifyToken: string;
  appSecret?: string;
  pageAccessToken?: string;
  pageId?: string;
  businessInstagramId?: string;
  businessInstagramUsername?: string;
  hubspotDealPipeline?: string;
  hubspotDealStage?: string;
  hubspotClosedDealStageIds?: string[];
  syncCommentsToHubSpot?: boolean;
  captureRawPayloads?: boolean;
  captureRawPayloadsUntil?: string;
};

export class InstagramWebhookConfigRegistry {
  constructor(private readonly businesses: InstagramBusinessWebhookConfig[]) {}

  static fromEnv(): InstagramWebhookConfigRegistry {
    const rawConfig = process.env.META_INSTAGRAM_BUSINESSES_JSON?.trim();

    if (rawConfig) {
      const parsed = JSON.parse(rawConfig) as InstagramBusinessWebhookConfig[];
      return new InstagramWebhookConfigRegistry(parsed);
    }

    return new InstagramWebhookConfigRegistry([
      {
        businessKey: 'default',
        verifyToken: process.env.META_VERIFY_TOKEN || process.env.INSTAGRAM_WEBHOOK_VERIFY_TOKEN || '',
        appSecret: process.env.META_APP_SECRET || '',
        pageAccessToken: process.env.META_PAGE_ACCESS_TOKEN || '',
        pageId: process.env.META_PAGE_ID || '',
        businessInstagramId: process.env.META_IG_USER_ID || '',
        businessInstagramUsername: process.env.META_IG_USERNAME || '',
        hubspotDealPipeline: '',
        hubspotDealStage: '',
        hubspotClosedDealStageIds: (process.env.HUBSPOT_INSTAGRAM_CLOSED_DEAL_STAGE_IDS || '')
          .split(',')
          .map((stageId) => stageId.trim())
          .filter(Boolean),
        syncCommentsToHubSpot: (process.env.META_INSTAGRAM_SYNC_COMMENTS_TO_HUBSPOT || '').trim().toLowerCase() === 'true',
        captureRawPayloads: (process.env.META_INSTAGRAM_CAPTURE_RAW_PAYLOADS || '').trim().toLowerCase() === 'true',
        captureRawPayloadsUntil: process.env.META_INSTAGRAM_CAPTURE_RAW_PAYLOADS_UNTIL || '',
      },
    ]);
  }

  getBusinessConfig(businessKey: string): InstagramBusinessWebhookConfig | null {
    return this.businesses.find((business) => business.businessKey === businessKey) || null;
  }
}
