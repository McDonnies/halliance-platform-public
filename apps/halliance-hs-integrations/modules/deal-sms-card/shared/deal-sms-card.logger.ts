import { getErrorContext } from '@halliance/logger';
import { createAppLogger } from '@config/logger';

export const dealSmsCardLogger = createAppLogger(
    'halliance-hs-integrations',
    { service: 'deal-sms-card' },
    'deal-sms-card',
);
export { getErrorContext };
