export type EbayWebhookVerificationConfig = {
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  devId: string;
  environment: 'PRODUCTION';
  redirectUri: string;
};

export type EbayWebhookConfig = {
  endpoint: string;
  verificationToken: string;
  verification: EbayWebhookVerificationConfig;
};

export const getEbayWebhookConfig = (): EbayWebhookConfig => ({
  endpoint: process.env.EBAY_WEBHOOK_ENDPOINT ?? '',
  verificationToken: process.env.EBAY_VERIFICATION_TOKEN ?? '',
  verification: {
    baseUrl: 'api.ebay.com',
    clientId: process.env.EBAY_CLIENT_ID ?? '',
    clientSecret: process.env.EBAY_CLIENT_SECRET ?? '',
    devId: process.env.EBAY_DEV_ID ?? '',
    environment: 'PRODUCTION',
    redirectUri: process.env.EBAY_REDIRECT_URI ?? '',
  },
});
