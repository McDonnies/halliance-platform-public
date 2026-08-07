import path from 'path';
import {
    HallianceLogger,
    getErrorContext,
    type LogLevel,
} from '@halliance/logger';

const LOG_DIR = path.resolve(process.cwd(), 'logs');
const LOG_LEVEL = (process.env.LOG_LEVEL || 'info') as LogLevel;
const LOG_TO_FILE = process.env.LOG_TO_FILE !== 'false';
const LOG_TO_CONSOLE = process.env.LOG_TO_CONSOLE !== 'false';

type LoggerContext = Record<string, string | number | boolean | null>;

export function createAppLogger(app: string, defaultContext: LoggerContext = {}, filePrefix = app) {
    return new HallianceLogger({
        app,
        filePrefix,
        logDir: LOG_DIR,
        level: LOG_LEVEL,
        prettyJson: true,
        consoleEnabled: LOG_TO_CONSOLE,
        fileEnabled: LOG_TO_FILE,
        defaultContext,
        rotation: {
            frequency: 'daily',
            maxFiles: 14,
        },
    });
}

export const logger = createAppLogger('halliance-hs-integrations');
export const hubspotLogger = createAppLogger('halliance-hs-integrations', { service: 'hubspot' }, 'hubspot');
export const aircallLogger = createAppLogger('halliance-hs-integrations', { service: 'aircall' }, 'aircall');
export const integrationLogger = createAppLogger('halliance-hs-integrations', { service: 'integration' }, 'integration');
export const syncHubSpotOwnerToAircallLogger = createAppLogger(
    'halliance-hs-integrations',
    { service: 'command' },
    'sync-hubspot-owner-to-aircall',
);
export const salesIqHubSpotLeadsLogger = createAppLogger(
    'halliance-hs-integrations',
    { service: 'salesiq-hubspot-leads' },
    'salesiq-hubspot-leads',
);

export { getErrorContext };
