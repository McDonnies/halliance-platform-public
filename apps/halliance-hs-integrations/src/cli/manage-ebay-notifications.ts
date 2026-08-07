import 'dotenv/config';
import { EbayNotificationApiClient, type EbayRequestResult } from '@halliance/api-clients';
import { EbayAccountRegistry, type EbayAccountConfig } from '@shared/infrastructure/ebay/ebay-account-registry';

const [resource, action, ...args] = process.argv.slice(2);

const appClient = new EbayNotificationApiClient();
const ebayAccountRegistry = EbayAccountRegistry.fromEnv();
const USER_NOTIFICATION_BASE_SCOPES = [
  'https://api.ebay.com/oauth/api_scope',
  'https://api.ebay.com/oauth/api_scope/commerce.notification.subscription',
];

function env(name: string, fallback = ''): string {
  return (process.env[name] ?? fallback).trim();
}

function normalizeValue(value: string | null | undefined): string | null {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}

function requireValue(value: string | undefined, message: string): string {
  const normalized = value?.trim();
  if (!normalized) {
    console.error(message);
    process.exit(1);
  }

  return normalized;
}

function splitFlags(argv: string[]): { values: string[]; accountId: string | null } {
  const values: string[] = [];
  let accountId: string | null = null;

  for (let index = 0; index < argv.length; index += 1) {
    const current = argv[index];
    if (current === '--account') {
      accountId = requireValue(argv[index + 1], '--account requires a value.');
      index += 1;
      continue;
    }

    values.push(current);
  }

  return {
    values,
    accountId,
  };
}

const { values: commandArgs, accountId } = splitFlags(args);

function requireAccountRegistry(): void {
  if (!ebayAccountRegistry.isEmpty()) {
    return;
  }

  console.error(
    'No eBay accounts configured. Set EBAY_ACCOUNT_IDS with EBAY_ACCOUNT_<ID>_REFRESH_TOKEN variables.',
  );
  process.exit(1);
}

function resolveAccount(): EbayAccountConfig {
  requireAccountRegistry();

  if (!accountId) {
    console.error('--account <accountId> is required for this command.');
    process.exit(1);
  }

  const matchedAccount = ebayAccountRegistry.resolveById(accountId);
  if (!matchedAccount) {
    console.error(`Configured eBay account not found: ${accountId}`);
    process.exit(1);
  }

  return matchedAccount;
}

function getUserClient(scopes?: string[]) {
  const account = resolveAccount();
  return {
    account,
    client: ebayAccountRegistry.createNotificationClient(account, scopes),
  };
}

function mergeScopes(scopes: Array<string | null | undefined>): string[] {
  return [...new Set(scopes.map((scope) => normalizeValue(scope)).filter((scope): scope is string => Boolean(scope)))];
}

async function getTopicScopedUserClient(topicId: string) {
  const baseClientInfo = getUserClient(USER_NOTIFICATION_BASE_SCOPES);
  const topicResult = await baseClientInfo.client.getTopic(topicId);
  if (!topicResult.ok) {
    console.error(`Topic get failed for ${topicId}:`, topicResult.error, topicResult.status);
    process.exit(1);
  }

  const topicScopes = Array.isArray(topicResult.data.authorizationScopes)
    ? topicResult.data.authorizationScopes
    : [];

  const mergedScopes = mergeScopes([...USER_NOTIFICATION_BASE_SCOPES, ...topicScopes]);

  return {
    account: baseClientInfo.account,
    client: ebayAccountRegistry.createNotificationClient(baseClientInfo.account, mergedScopes),
  };
}

function getPagedArgs(): { limit: number; continuationToken?: string } {
  const limitArg = commandArgs[0];
  const continuationToken = commandArgs[1]?.trim();
  const limit = limitArg && Number.isFinite(Number(limitArg)) ? Number(limitArg) : 20;

  return {
    limit,
    continuationToken: continuationToken || undefined,
  };
}

function getDestinationPayload() {
  const destinationId = requireValue(commandArgs[0], 'Destination ID is required. Pass it as the first argument.');
  const endpoint = requireValue(commandArgs[1], 'Endpoint is required. Pass it as the second argument.');
  const verificationToken = requireValue(
    env('EBAY_VERIFICATION_TOKEN'),
    'EBAY_VERIFICATION_TOKEN must be set in .env',
  );

  return {
    destinationId,
    payload: {
      name: destinationId,
      status: 'ENABLED' as const,
      deliveryConfig: {
        endpoint,
        verificationToken,
      },
    },
  };
}

function getSubscriptionPayload(
  destinationIdInput?: string,
  topicIdInput?: string,
  schemaVersionInput?: string,
) {
  const destinationId = requireValue(destinationIdInput, 'Destination ID is required. Pass it as the first argument.');
  const topicId = requireValue(topicIdInput, 'Topic ID is required. Pass it as the second argument.');
  const schemaVersion = schemaVersionInput?.trim() || '1.0';

  return {
    destinationId,
    topicId,
    payload: {
      destinationId,
      topicId,
      status: 'ENABLED' as const,
      payload: {
        deliveryProtocol: 'HTTPS' as const,
        format: 'JSON' as const,
        schemaVersion,
      },
    },
  };
}

function getFilterPayload() {
  const subscriptionId = requireValue(
    commandArgs[0],
    'Subscription ID is required. Pass it as the first argument.',
  );
  const filterSchemaJson = requireValue(
    commandArgs[1],
    'Filter schema JSON is required. Pass it as the second argument.',
  );

  try {
    return {
      subscriptionId,
      payload: {
        filterSchema: JSON.parse(filterSchemaJson) as Record<string, unknown>,
      },
    };
  } catch {
    console.error('Filter schema must be valid JSON.');
    process.exit(1);
  }
}

function printSuccess<T>(label: string, result: EbayRequestResult<T>): void {
  if (!result.ok) {
    console.error(`${label} failed:`, result.error, result.status);
    process.exit(1);
  }

  console.log(`${label} ok.`);
  if (typeof result.data !== 'undefined') {
    console.dir(result.data, { depth: null });
  }
  if (result.headers?.location) {
    console.log('Location:', result.headers.location);
  }
}

function printUsage(): void {
  console.log(`
Usage: npm run manage-ebay-notifications:dev <resource> <action> [args] [--account <accountId>]

Resources:
  accounts
    list
    endpoint <accountId> [baseEndpoint]

  config
    get
    set <alertEmail>

  destination
    list [limit] [continuationToken]
    get <destinationId>
    create <destinationId> <endpoint>
    create-for-account <accountId> <destinationId> [baseEndpoint]
    update <destinationId> <endpoint>
    update-for-account <accountId> <destinationId> [baseEndpoint]
    delete <destinationId>

  topic
    list [limit] [continuationToken]
    get <topicId>

  subscription
    list [limit] [continuationToken]
    get <subscriptionId>
    create <destinationId> <topicId> [schemaVersion]
    update <subscriptionId> <destinationId> <topicId> [schemaVersion]
    test <subscriptionId>
    delete <subscriptionId>

  filter
    get <subscriptionId> <filterId>
    create <subscriptionId> <filterSchemaJson>
    delete <subscriptionId> <filterId>
  `);
}

function resolveEndpointBase(explicitBase?: string): string {
  const value = normalizeValue(explicitBase) ?? normalizeValue(env('EBAY_WEBHOOK_ENDPOINT')) ?? undefined;
  return requireValue(value, 'Webhook base endpoint is required. Pass it explicitly or set EBAY_WEBHOOK_ENDPOINT in .env.');
}

function buildAccountEndpoint(account: EbayAccountConfig, explicitBase?: string): string {
  return EbayAccountRegistry.buildWebhookEndpoint(resolveEndpointBase(explicitBase), account.id);
}

async function handleAccounts(): Promise<void> {
  switch (action) {
    case 'list':
      requireAccountRegistry();
      console.dir(
        ebayAccountRegistry.listAccounts().map((account) => ({
          id: account.id,
        })),
        { depth: null },
      );
      return;
    case 'endpoint': {
      const account = ebayAccountRegistry.resolveById(
        requireValue(commandArgs[0], 'Account ID is required. Pass it as the first argument.'),
      );
      if (!account) {
        console.error(`Configured eBay account not found: ${commandArgs[0]}`);
        process.exit(1);
      }

      console.log(buildAccountEndpoint(account, commandArgs[1]));
      return;
    }
    default:
      printUsage();
  }
}

async function handleConfig(): Promise<void> {
  switch (action) {
    case 'get':
      printSuccess('Config get', await appClient.getConfig());
      return;
    case 'set': {
      const alertEmail = requireValue(
        commandArgs[0],
        'Alert email is required. Pass it as the first argument.',
      );
      printSuccess('Config update', await appClient.updateConfig({ alertEmail }));
      return;
    }
    default:
      printUsage();
  }
}

async function handleDestination(): Promise<void> {
  switch (action) {
    case 'list': {
      const { limit, continuationToken } = getPagedArgs();
      printSuccess('Destination list', await appClient.getDestinations(limit, continuationToken));
      return;
    }
    case 'get': {
      const destinationId = commandArgs[0]?.trim();
      printSuccess(
        'Destination get',
        await appClient.getDestination(
          requireValue(destinationId, 'Destination ID is required. Pass it as the first argument.'),
        ),
      );
      return;
    }
    case 'create': {
      const { payload } = getDestinationPayload();
      printSuccess('Destination create', await appClient.createDestination(payload));
      return;
    }
    case 'create-for-account': {
      const account = ebayAccountRegistry.resolveById(
        requireValue(commandArgs[0], 'Account ID is required. Pass it as the first argument.'),
      );
      if (!account) {
        console.error(`Configured eBay account not found: ${commandArgs[0]}`);
        process.exit(1);
      }

      const destinationId = requireValue(commandArgs[1], 'Destination ID is required. Pass it as the second argument.');
      const verificationToken = requireValue(
        env('EBAY_VERIFICATION_TOKEN'),
        'EBAY_VERIFICATION_TOKEN must be set in .env',
      );
      printSuccess(
        'Destination create',
        await appClient.createDestination({
          name: destinationId,
          status: 'ENABLED',
          deliveryConfig: {
            endpoint: buildAccountEndpoint(account, commandArgs[2]),
            verificationToken,
          },
        }),
      );
      return;
    }
    case 'update': {
      const { destinationId, payload } = getDestinationPayload();
      printSuccess('Destination update', await appClient.updateDestination(destinationId, payload));
      return;
    }
    case 'update-for-account': {
      const account = ebayAccountRegistry.resolveById(
        requireValue(commandArgs[0], 'Account ID is required. Pass it as the first argument.'),
      );
      if (!account) {
        console.error(`Configured eBay account not found: ${commandArgs[0]}`);
        process.exit(1);
      }

      const destinationId = requireValue(commandArgs[1], 'Destination ID is required. Pass it as the second argument.');
      const verificationToken = requireValue(
        env('EBAY_VERIFICATION_TOKEN'),
        'EBAY_VERIFICATION_TOKEN must be set in .env',
      );
      printSuccess(
        'Destination update',
        await appClient.updateDestination(destinationId, {
          name: destinationId,
          status: 'ENABLED',
          deliveryConfig: {
            endpoint: buildAccountEndpoint(account, commandArgs[2]),
            verificationToken,
          },
        }),
      );
      return;
    }
    case 'delete': {
      const destinationId = requireValue(commandArgs[0], 'Destination ID is required.');
      printSuccess('Destination delete', await appClient.deleteDestination(destinationId));
      return;
    }
    default:
      printUsage();
  }
}

async function handleTopic(): Promise<void> {
  const { client } = getUserClient(USER_NOTIFICATION_BASE_SCOPES);

  switch (action) {
    case 'list': {
      const { limit, continuationToken } = getPagedArgs();
      printSuccess('Topic list', await client.getTopics(limit, continuationToken));
      return;
    }
    case 'get': {
      const topicId = requireValue(commandArgs[0], 'Topic ID is required. Pass it as the first argument.');
      printSuccess('Topic get', await client.getTopic(topicId));
      return;
    }
    default:
      printUsage();
  }
}

async function handleSubscription(): Promise<void> {
  switch (action) {
    case 'list': {
      const { client } = getUserClient(USER_NOTIFICATION_BASE_SCOPES);
      const { limit, continuationToken } = getPagedArgs();
      printSuccess('Subscription list', await client.getSubscriptions(limit, continuationToken));
      return;
    }
    case 'get': {
      const { client } = getUserClient(USER_NOTIFICATION_BASE_SCOPES);
      const subscriptionId = requireValue(
        commandArgs[0],
        'Subscription ID is required. Pass it as the first argument.',
      );
      printSuccess('Subscription get', await client.getSubscription(subscriptionId));
      return;
    }
    case 'create': {
      const { payload } = getSubscriptionPayload(commandArgs[0], commandArgs[1], commandArgs[2]);
      const { client } = await getTopicScopedUserClient(payload.topicId);
      printSuccess('Subscription create', await client.createSubscription(payload));
      return;
    }
    case 'update': {
      const subscriptionId = requireValue(
        commandArgs[0],
        'Subscription ID is required. Pass it as the first argument.',
      );
      const { payload } = getSubscriptionPayload(commandArgs[1], commandArgs[2], commandArgs[3]);
      const { client } = await getTopicScopedUserClient(payload.topicId);
      printSuccess('Subscription update', await client.updateSubscription(subscriptionId, payload));
      return;
    }
    case 'test': {
      const { client } = getUserClient(USER_NOTIFICATION_BASE_SCOPES);
      const subscriptionId = requireValue(
        commandArgs[0],
        'Subscription ID is required. Pass it as the first argument.',
      );
      printSuccess('Subscription test', await client.testSubscription(subscriptionId));
      return;
    }
    case 'delete': {
      const { client } = getUserClient(USER_NOTIFICATION_BASE_SCOPES);
      const subscriptionId = requireValue(commandArgs[0], 'Subscription ID is required.');
      printSuccess('Subscription delete', await client.deleteSubscription(subscriptionId));
      return;
    }
    default:
      printUsage();
  }
}

async function handleFilter(): Promise<void> {
  const { client } = getUserClient(USER_NOTIFICATION_BASE_SCOPES);

  switch (action) {
    case 'get': {
      const subscriptionId = requireValue(
        commandArgs[0],
        'Subscription ID is required. Pass it as the first argument.',
      );
      const filterId = requireValue(
        commandArgs[1],
        'Filter ID is required. Pass it as the second argument.',
      );
      printSuccess('Filter get', await client.getSubscriptionFilter(subscriptionId, filterId));
      return;
    }
    case 'create': {
      const { subscriptionId, payload } = getFilterPayload();
      printSuccess('Filter create', await client.createSubscriptionFilter(subscriptionId, payload));
      return;
    }
    case 'delete': {
      const subscriptionId = requireValue(
        commandArgs[0],
        'Subscription ID is required. Pass it as the first argument.',
      );
      const filterId = requireValue(commandArgs[1], 'Filter ID is required. Pass it as the second argument.');
      printSuccess('Filter delete', await client.deleteSubscriptionFilter(subscriptionId, filterId));
      return;
    }
    default:
      printUsage();
  }
}

async function main() {
  switch (resource) {
    case 'accounts':
      await handleAccounts();
      return;
    case 'config':
      await handleConfig();
      return;
    case 'destination':
      await handleDestination();
      return;
    case 'topic':
      await handleTopic();
      return;
    case 'subscription':
      await handleSubscription();
      return;
    case 'filter':
      await handleFilter();
      return;
    default:
      printUsage();
  }
}

main().catch((error) => {
  console.error('Unexpected error:', error);
  process.exit(1);
});
