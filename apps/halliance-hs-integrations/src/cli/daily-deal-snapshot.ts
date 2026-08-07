import 'dotenv/config';
import { getErrorContext, integrationLogger } from '@config/logger';
import { DailyDealSnapshotModule } from '@modules/daily-deal-snapshot/daily-deal-snapshot.module';

function hasFlag(flag: string): boolean {
  return process.argv.includes(flag);
}

function getNamedArgument(name: string): string {
  const index = process.argv.findIndex((arg) => arg === name);
  if (index < 0) {
    return '';
  }

  return process.argv[index + 1]?.trim() || '';
}

function getOptionalPositiveInteger(name: string): number | undefined {
  const raw = getNamedArgument(name);
  if (!raw) {
    return undefined;
  }

  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }

  return parsed;
}

function printUsage(): void {
  console.log(`
Usage: npm run snapshot:daily -- [options]

Options:
  --dry-run                  Preview changes without writing to HubSpot
  --limit <N>                Process only the first N candidate deals
`);
}

async function run(): Promise<void> {
  if (hasFlag('--help') || hasFlag('-h')) {
    printUsage();
    process.exit(0);
  }

  const dryRun = hasFlag('--dry-run');
  const limit = getOptionalPositiveInteger('--limit');
  const module = new DailyDealSnapshotModule();

  integrationLogger.info({ dryRun, limit: limit ?? null }, 'Starting CLI: daily deal snapshot');
  await module.run({
    dryRun,
    limit,
  });
  integrationLogger.info({ dryRun, limit: limit ?? null }, 'CLI finished: daily deal snapshot');
}

run()
  .then(() => {
    process.exit(0);
  })
  .catch((error) => {
    integrationLogger.error(getErrorContext(error), 'CLI failed: daily deal snapshot');
    process.exit(1);
  });
