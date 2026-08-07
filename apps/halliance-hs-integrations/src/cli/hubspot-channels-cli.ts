import 'dotenv/config';
import { HubSpotPublicClient, type HubSpotCreateChannelRequest } from '@halliance/api-clients';
import { EbayAccountRegistry } from '@shared/infrastructure/ebay/ebay-account-registry';

const [command, ...args] = process.argv.slice(2);
const client = new HubSpotPublicClient();
const ebayAccountRegistry = EbayAccountRegistry.fromEnv();

function env(name: string, fallback = ''): string {
  return (process.env[name] ?? fallback).trim();
}

function optionalArg(index: number): string | undefined {
  const value = args[index]?.trim();
  return value ? value : undefined;
}

function requireValue(value: string | undefined, message: string): string {
  const normalized = value?.trim();
  if (!normalized) {
    console.error(message);
    process.exit(1);
  }

  return normalized;
}

function resolveChannelId(): string {
  return requireValue(env('HUBSPOT_EBAY_CHANNEL_ID'), 'HUBSPOT_EBAY_CHANNEL_ID must be set in .env');
}

function printUsage(): void {
  console.log(`
Usage: npm run hubspot-channels:dev <command> [args]

Commands:
  create-channel <name> <webhookUrl> [description]
  create-account <accountName> <recipientDeliveryId>
  create-account-from-ebay <accountId> [accountName]
  update-webhook [url]
  list-channels
  list-accounts [channelId]
  delete-channel <channelId> --confirm
  delete-account <accountId> [channelId] --confirm
  info
  validate
  `);
}

function buildDefaultChannelPayload(name: string, webhookUrl: string, description?: string): HubSpotCreateChannelRequest {
  return {
    name,
    webhookUrl,
    channelDescription: description?.trim() || 'eBay buyer-seller messaging with contact matching',
    capabilities: {
      deliveryIdentifierTypes: ['HS_EMAIL_ADDRESS', 'CHANNEL_SPECIFIC_OPAQUE_ID'],
      richText: [],
      allowConversationStart: true,
      allowMultipleRecipients: false,
      allowInlineImages: false,
      allowOutgoingMessages: true,
      outgoingAttachmentTypes: [],
      threadingModel: 'DELIVERY_IDENTIFIER',
    },
  };
}

async function createChannel(): Promise<void> {
  const name = requireValue(optionalArg(0), 'Channel name is required. Pass it as the first argument.');
  const webhookUrl = requireValue(optionalArg(1), 'Webhook URL is required. Pass it as the second argument.');
  const description = optionalArg(2);
  const result = await client.createChannel(buildDefaultChannelPayload(name, webhookUrl, description));

  if (!result.ok) {
    console.error('Create channel failed:', result.error, result.status);
    process.exit(1);
  }

  console.log('Channel created.');
  console.dir(result.data, { depth: null });
  console.log(`Add to your .env: HUBSPOT_EBAY_CHANNEL_ID=${result.data.id}`);
}

async function createAccount(): Promise<void> {
  const accountName = requireValue(optionalArg(0), 'Account name is required. Pass it as the first argument.');
  const recipientDeliveryId = requireValue(
    optionalArg(1),
    'Recipient delivery identifier is required. Pass it as the second argument.',
  );
  await createAccountWithValues(null, accountName, recipientDeliveryId);
}

async function createAccountFromEbay(): Promise<void> {
  const accountId = requireValue(optionalArg(0), 'Account ID is required. Pass it as the first argument.');
  const ebayAccount = ebayAccountRegistry.resolveById(accountId);
  if (!ebayAccount) {
    console.error(`Configured eBay account not found: ${accountId}`);
    process.exit(1);
  }

  const accountName = optionalArg(1) ?? ebayAccount.id;
  const recipientDeliveryId = ebayAccount.id;
  await createAccountWithValues(accountId, accountName, recipientDeliveryId);
}

async function createAccountWithValues(
  accountId: string | null,
  accountName: string,
  recipientDeliveryId: string,
): Promise<void> {
  const channelId = resolveChannelId();

  const inboxesResult = await client.listInboxes();
  if (!inboxesResult.ok) {
    console.error('List inboxes failed:', inboxesResult.error, inboxesResult.status);
    process.exit(1);
  }

  const inbox = inboxesResult.data.find((item) => item.type === 'INBOX');
  if (!inbox?.id) {
    console.error('No HubSpot inbox with type INBOX was found.');
    process.exit(1);
  }

  const result = await client.createChannelAccount(channelId, {
    name: accountName,
    inboxId: inbox.id,
    deliveryIdentifier: {
      type: 'CHANNEL_SPECIFIC_OPAQUE_ID',
      value: recipientDeliveryId,
    },
  });

  if (!result.ok) {
    console.error('Create channel account failed:', result.error, result.status);
    process.exit(1);
  }

  console.log('Channel account created.');
  console.dir(result.data, { depth: null });
  if (accountId) {
    console.log(
      `HubSpot channel account created for account id: ${accountId}`,
    );
  } else {
    console.log('HubSpot channel account created.');
  }
  console.log(`Selected INBOX: ${inbox.id}`);
  console.log(`Account delivery identifier: ${recipientDeliveryId}`);
}

async function updateWebhook(): Promise<void> {
  const channelId = resolveChannelId();
  const webhookUrl = requireValue(
    optionalArg(0) ?? env('HUBSPOT_EBAY_WEBHOOK_URL'),
    'Webhook URL is required. Pass it as the first argument or set HUBSPOT_EBAY_WEBHOOK_URL in .env.',
  );
  const result = await client.updateChannel(channelId, { webhookUrl });

  if (!result.ok) {
    console.error('Update webhook failed:', result.error, result.status);
    process.exit(1);
  }

  console.log('Webhook updated.');
  console.dir(result.data, { depth: null });
}

async function listChannels(): Promise<void> {
  const result = await client.listChannels();
  if (!result.ok) {
    console.error('List channels failed:', result.error, result.status);
    process.exit(1);
  }

  console.dir(result.data.results, { depth: null });
}

async function listAccounts(): Promise<void> {
  const channelId = optionalArg(0) ?? resolveChannelId();
  const result = await client.listChannelAccounts(channelId);
  if (!result.ok) {
    console.error('List accounts failed:', result.error, result.status);
    process.exit(1);
  }

  console.dir(result.data.results, { depth: null });
}

async function deleteAccount(): Promise<void> {
  if (!args.includes('--confirm')) {
    console.error('Refusing to delete channel account without --confirm.');
    process.exit(1);
  }

  const accountId = requireValue(optionalArg(0), 'Account ID is required. Pass it as the first argument.');
  const channelId = optionalArg(1) ?? resolveChannelId();
  const result = await client.deleteChannelAccount(channelId, accountId);

  if (!result.ok) {
    console.error('Delete account failed:', result.error, result.status);
    process.exit(1);
  }

  console.log('Channel account deleted.');
}

async function deleteChannel(): Promise<void> {
  if (!args.includes('--confirm')) {
    console.error('Refusing to delete channel without --confirm.');
    process.exit(1);
  }

  const channelId = requireValue(optionalArg(0), 'Channel ID is required. Pass it as the first argument.');
  const result = await client.deleteChannel(channelId);

  if (!result.ok) {
    console.error('Delete channel failed:', result.error, result.status);
    process.exit(1);
  }

  console.log('Channel deleted.');
}

function info(): void {
  console.dir(
    {
      HUBSPOT_CLIENT_ID: Boolean(env('HUBSPOT_CLIENT_ID')),
      HUBSPOT_CLIENT_SECRET: Boolean(env('HUBSPOT_CLIENT_SECRET')),
      HUBSPOT_PUBLIC_APP_REFRESH_TOKEN: Boolean(env('HUBSPOT_PUBLIC_APP_REFRESH_TOKEN')),
      HUBSPOT_HAPIKEY: Boolean(env('HUBSPOT_HAPIKEY')),
      HUBSPOT_APP_ID: env('HUBSPOT_APP_ID') || null,
      HUBSPOT_EBAY_CHANNEL_ID: env('HUBSPOT_EBAY_CHANNEL_ID') || null,
      HUBSPOT_EBAY_WEBHOOK_URL: env('HUBSPOT_EBAY_WEBHOOK_URL') || null,
      EBAY_ACCOUNTS: ebayAccountRegistry.listAccounts().map((account) => account.id),
    },
    { depth: null },
  );
}

async function validate(): Promise<void> {
  const channelsResult = await client.listChannels();
  if (!channelsResult.ok) {
    console.error('Developer credential validation failed:', channelsResult.error, channelsResult.status);
    process.exit(1);
  }

  const inboxesResult = await client.listInboxes();
  if (!inboxesResult.ok) {
    console.error('OAuth credential validation failed:', inboxesResult.error, inboxesResult.status);
    process.exit(1);
  }

  const inbox = inboxesResult.data.find((item) => item.type === 'INBOX') ?? null;
  console.log('Validation ok.');
  console.log(`Channels available: ${channelsResult.data.results.length}`);
  console.log(`Inboxes available: ${inboxesResult.data.length}`);
  console.log(`INBOX found: ${inbox ? `${inbox.name ?? inbox.id} (${inbox.id})` : 'no'}`);

  const configuredChannelId = env('HUBSPOT_EBAY_CHANNEL_ID');
  if (configuredChannelId) {
    const accountsResult = await client.listChannelAccounts(configuredChannelId);
    if (!accountsResult.ok) {
      console.error('Configured channel account validation failed:', accountsResult.error, accountsResult.status);
      process.exit(1);
    }

    console.log(`Accounts in configured channel ${configuredChannelId}: ${accountsResult.data.results.length}`);
  }
}

async function main(): Promise<void> {
  switch (command) {
    case 'create-channel':
      await createChannel();
      return;
    case 'create-account':
      await createAccount();
      return;
    case 'create-account-from-ebay':
      await createAccountFromEbay();
      return;
    case 'update-webhook':
      await updateWebhook();
      return;
    case 'list-channels':
      await listChannels();
      return;
    case 'list-accounts':
      await listAccounts();
      return;
    case 'delete-channel':
      await deleteChannel();
      return;
    case 'delete-account':
      await deleteAccount();
      return;
    case 'info':
      info();
      return;
    case 'validate':
      await validate();
      return;
    default:
      printUsage();
  }
}

main().catch((error) => {
  console.error('Unexpected error:', error);
  process.exit(1);
});
