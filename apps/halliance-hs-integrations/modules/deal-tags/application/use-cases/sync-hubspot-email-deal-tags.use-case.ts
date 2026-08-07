import { HubSpotClient } from '@halliance/api-clients';
import { getErrorContext, hubspotLogger, integrationLogger } from '@config/logger';
import { DealUpdateLockService } from '@shared/infrastructure/locks/deal-update-lock.service';

export type SyncHubSpotEmailDealTagsPayload = {
    emailId?: string | number | null;
    subscriptionType?: string | null;
};

type EmailDealTagValue = '0' | '1';
type DealTagUpdateProperties = Record<string, string>;
type DealProperties = Record<string, string | null | undefined>;

const UNREAD_EMAIL_PROPERTY = 'unread_email_unresolved';
const UNREAD_SMS_PROPERTY = 'unread_sms_unresolved';
const MISSED_CALL_PROPERTY = 'missed_call_unresolved';
const TOUCHES_COUNT_PROPERTY = 'touches_count';

export class SyncHubSpotEmailDealTagsUseCase {
    constructor(
        private readonly hubspotClient: HubSpotClient,
        private readonly dealUpdateLockService: DealUpdateLockService,
    ) {}

    private resolveTargetValue(emailDirection: string): EmailDealTagValue | null {
        if (emailDirection === 'INCOMING_EMAIL') {
            return '1';
        }

        if (emailDirection === 'EMAIL') {
            return '0';
        }

        return null;
    }

    private parseTouchesCount(value: string | null | undefined): number {
        const count = Number(value);
        if (!Number.isFinite(count) || count < 0) {
            return 0;
        }

        return Math.trunc(count);
    }

    async execute(payload: SyncHubSpotEmailDealTagsPayload): Promise<void> {
        const emailId = payload.emailId == null ? '' : String(payload.emailId).trim();
        const subscriptionType = payload.subscriptionType?.trim() || '';

        if (!emailId) {
            hubspotLogger.warn({ payload }, 'Skipping HubSpot email deal tags sync because emailId is missing');
            return;
        }

        try {
            integrationLogger.info({ emailId, subscriptionType }, 'Starting HubSpot email deal tags sync');

            const emailResult = await this.hubspotClient.getEmailContent(emailId);
            if (!emailResult.ok) {
                throw new Error(`Failed to fetch HubSpot email ${emailId}: ${emailResult.error}`);
            }

            const emailDirection = emailResult.data.properties?.hs_email_direction?.trim() || '';
            const targetValue = this.resolveTargetValue(emailDirection);
            if (!targetValue) {
                hubspotLogger.info({ emailId, emailDirection }, 'Skipping unsupported HubSpot email direction');
                return;
            }
            const shouldIncrementTouches = emailDirection === 'EMAIL';

            const contactsResult = await this.hubspotClient.getAssociatedObjectContacts('emails', emailId);
            if (!contactsResult.ok) {
                throw new Error(`Failed to fetch associated contacts for email ${emailId}: ${contactsResult.error}`);
            }

            const contactIds = [...new Set(
                contactsResult.data.results
                    .map((association) => String(association.toObjectId || '').trim())
                    .filter(Boolean),
            )];

            if (!contactIds.length) {
                hubspotLogger.warn({ emailId }, 'No HubSpot contacts associated with email, skipping');
                return;
            }

            let updatedDeals = 0;
            let skippedDeals = 0;
            let totalDeals = 0;
            const processedDealIds = new Set<string>();

            for (const contactId of contactIds) {
                const deals = [];
                let after = '';

                do {
                    const dealsResult = await this.hubspotClient.searchDealsByAssociatedContact(contactId, {
                        limit: 100,
                        ...(after ? { after } : {}),
                        properties: [UNREAD_EMAIL_PROPERTY, UNREAD_SMS_PROPERTY, MISSED_CALL_PROPERTY, TOUCHES_COUNT_PROPERTY],
                    });

                    if (!dealsResult.ok) {
                        throw new Error(`Failed to search HubSpot deals by contact ${contactId}: ${dealsResult.error}`);
                    }

                    deals.push(...dealsResult.data.results);
                    after = dealsResult.data.paging?.next?.after?.trim() || '';
                } while (after);

                if (!deals.length) {
                    hubspotLogger.warn({ emailId, contactId }, 'No HubSpot deals found for email contact, skipping');
                    continue;
                }

                totalDeals += deals.length;

                for (const deal of deals) {
                    const dealId = deal.id?.trim() || '';
                    if (!dealId) {
                        skippedDeals += 1;
                        continue;
                    }

                    if (processedDealIds.has(dealId)) {
                        skippedDeals += 1;
                        continue;
                    }

                    processedDealIds.add(dealId);

                    const wasUpdated = await this.dealUpdateLockService.withLock(dealId, async () => {
                        const latestDealResult = await this.hubspotClient.getDeal(dealId, [
                            UNREAD_EMAIL_PROPERTY,
                            UNREAD_SMS_PROPERTY,
                            MISSED_CALL_PROPERTY,
                            TOUCHES_COUNT_PROPERTY,
                        ]);
                        if (!latestDealResult.ok) {
                            throw new Error(`Failed to fetch HubSpot deal ${dealId}: ${latestDealResult.error}`);
                        }

                        const latestDealProperties = latestDealResult.data.properties as DealProperties;
                        const currentUnreadEmailValue = latestDealProperties[UNREAD_EMAIL_PROPERTY]?.trim() || '';
                        const currentUnreadSmsValue = latestDealProperties[UNREAD_SMS_PROPERTY]?.trim() || '';
                        const currentMissedCallValue = latestDealProperties[MISSED_CALL_PROPERTY]?.trim() || '';

                        const propertiesToUpdate: DealTagUpdateProperties = {};

                        if (currentUnreadEmailValue !== targetValue) {
                            propertiesToUpdate[UNREAD_EMAIL_PROPERTY] = targetValue;
                        }

                        if (targetValue === '0' && currentUnreadSmsValue !== '0') {
                            propertiesToUpdate[UNREAD_SMS_PROPERTY] = '0';
                        }

                        if (targetValue === '0' && currentMissedCallValue !== '0') {
                            propertiesToUpdate[MISSED_CALL_PROPERTY] = '0';
                        }

                        if (shouldIncrementTouches) {
                            const currentTouchesCount = this.parseTouchesCount(latestDealProperties[TOUCHES_COUNT_PROPERTY]);
                            propertiesToUpdate[TOUCHES_COUNT_PROPERTY] = String(currentTouchesCount + 1);
                        }

                        if (Object.keys(propertiesToUpdate).length === 0) {
                            return false;
                        }

                        const updateResult = await this.hubspotClient.updateDeal(dealId, {
                            properties: propertiesToUpdate,
                        });

                        if (!updateResult.ok) {
                            throw new Error(`Failed to update HubSpot deal ${dealId}: ${updateResult.error}`);
                        }

                        return true;
                    });

                    if (wasUpdated) {
                        updatedDeals += 1;
                    } else {
                        skippedDeals += 1;
                    }
                }
            }

            integrationLogger.info(
                { emailId, subscriptionType, targetValue, totalContacts: contactIds.length, totalDeals, updatedDeals, skippedDeals },
                'Finished HubSpot email deal tags sync',
            );
        } catch (error) {
            integrationLogger.error(
                { ...getErrorContext(error), emailId, subscriptionType },
                'HubSpot email deal tags sync failed',
            );
            throw error;
        }
    }
}
