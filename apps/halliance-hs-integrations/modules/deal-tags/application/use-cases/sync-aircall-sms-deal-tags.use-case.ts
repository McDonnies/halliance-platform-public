import { HubSpotClient } from '@halliance/api-clients';
import { aircallLogger, getErrorContext, hubspotLogger, integrationLogger } from '@config/logger';
import { DealUpdateLockService } from '@shared/infrastructure/locks/deal-update-lock.service';
import { buildHubSpotPhoneSearchFormats, normalizePhoneForAircallSearch } from '@shared/utils/phone-normalization';

export type SyncAircallSmsDealTagsPayload = {
    event?: string | null;
    messageId?: string | null;
    externalNumber?: string | null;
};

type SmsDealTagValue = '0' | '1';
type DealTagUpdateProperties = Record<string, string>;
type DealProperties = Record<string, string | null | undefined>;

const TOUCHES_COUNT_PROPERTY = 'touches_count';
const UNREAD_EMAIL_PROPERTY = 'unread_email_unresolved';

export class SyncAircallSmsDealTagsUseCase {
    constructor(
        private readonly hubspotClient: HubSpotClient,
        private readonly dealUpdateLockService: DealUpdateLockService,
    ) {}

    private resolveTargetValue(eventName: string): SmsDealTagValue | null {
        if (eventName === 'message.received') {
            return '1';
        }

        if (eventName === 'message.sent') {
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

    async execute(payload: SyncAircallSmsDealTagsPayload): Promise<void> {
        const eventName = payload.event?.trim() || '';
        const messageId = payload.messageId?.trim() || '';
        const externalNumber = payload.externalNumber?.trim() || '';

        const targetValue = this.resolveTargetValue(eventName);
        if (!targetValue) {
            aircallLogger.info({ event: eventName, messageId }, 'Skipping unsupported Aircall SMS event');
            return;
        }

        if (!externalNumber) {
            aircallLogger.warn({ event: eventName, messageId }, 'Skipping Aircall SMS sync because external_number is empty');
            return;
        }

        const normalizedPhone = normalizePhoneForAircallSearch(externalNumber);
        if (!normalizedPhone) {
            aircallLogger.warn({ event: eventName, messageId, externalNumber }, 'Skipping Aircall SMS sync because phone normalization failed');
            return;
        }

        try {
            const phoneSearchFormats = buildHubSpotPhoneSearchFormats(normalizedPhone);
            const shouldIncrementTouches = eventName === 'message.sent';

            integrationLogger.info(
                {
                    event: eventName,
                    messageId,
                    externalNumber,
                    normalizedPhone: normalizedPhone.display,
                    additionalPhones: phoneSearchFormats.additionalPhones,
                    targetValue,
                },
                'Starting Aircall SMS deal tags sync',
            );

            const contactsResult = await this.hubspotClient.searchContactsByPhone(
                phoneSearchFormats.primaryPhone,
                phoneSearchFormats.additionalPhones,
            );
            if (!contactsResult.ok) {
                throw new Error(`Failed to search HubSpot contacts by phone ${normalizedPhone.display}: ${contactsResult.error}`);
            }

            const totalContacts = contactsResult.data.total ?? contactsResult.data.results.length;
            if (totalContacts === 0) {
                hubspotLogger.warn({ event: eventName, messageId, phone: normalizedPhone.display }, 'No HubSpot contact found for SMS phone');
                return;
            }

            const contact = contactsResult.data.results[0];
            const contactId = contact.id?.trim() || '';
            if (!contactId) {
                hubspotLogger.warn({ event: eventName, messageId, phone: normalizedPhone.display }, 'HubSpot contact id is empty, skipping');
                return;
            }

            if (totalContacts > 1 || contactsResult.data.results.length > 1) {
                hubspotLogger.warn(
                    {
                        event: eventName,
                        messageId,
                        phone: normalizedPhone.display,
                        totalContacts,
                        selectedContactId: contactId,
                        selectedCreatedAt: contact.properties?.createdate ?? contact.createdAt ?? null,
                    },
                    'Multiple HubSpot contacts found for SMS phone, selected the oldest contact',
                );
            }

            const deals = [];
            let after = '';

            do {
                const dealsResult = await this.hubspotClient.searchDealsByAssociatedContact(contactId, {
                    limit: 100,
                    ...(after ? { after } : {}),
                    properties: ['unread_sms_unresolved', 'missed_call_unresolved', UNREAD_EMAIL_PROPERTY, TOUCHES_COUNT_PROPERTY],
                });

                if (!dealsResult.ok) {
                    throw new Error(`Failed to search HubSpot deals by contact ${contactId}: ${dealsResult.error}`);
                }

                deals.push(...dealsResult.data.results);
                after = dealsResult.data.paging?.next?.after?.trim() || '';
            } while (after);

            if (!deals.length) {
                hubspotLogger.warn({ event: eventName, messageId, contactId }, 'No HubSpot deals found for contact, skipping');
                return;
            }

            let updatedDeals = 0;
            let skippedDeals = 0;

            for (const deal of deals) {
                const dealId = deal.id?.trim() || '';
                if (!dealId) {
                    skippedDeals += 1;
                    continue;
                }

                const wasUpdated = await this.dealUpdateLockService.withLock(dealId, async () => {
                    const latestDealResult = await this.hubspotClient.getDeal(dealId, [
                        'unread_sms_unresolved',
                        'missed_call_unresolved',
                        UNREAD_EMAIL_PROPERTY,
                        TOUCHES_COUNT_PROPERTY,
                    ]);
                    if (!latestDealResult.ok) {
                        throw new Error(`Failed to fetch HubSpot deal ${dealId}: ${latestDealResult.error}`);
                    }

                    const latestDealProperties = latestDealResult.data.properties as DealProperties;
                    const currentUnreadSmsValue = latestDealProperties.unread_sms_unresolved?.trim() || '';
                    const currentMissedCallValue = latestDealProperties.missed_call_unresolved?.trim() || '';
                    const currentUnreadEmailValue = latestDealProperties[UNREAD_EMAIL_PROPERTY]?.trim() || '';

                    const propertiesToUpdate: DealTagUpdateProperties = {};

                    if (currentUnreadSmsValue !== targetValue) {
                        propertiesToUpdate.unread_sms_unresolved = targetValue;
                    }

                    if (eventName === 'message.sent' && currentMissedCallValue !== '0') {
                        propertiesToUpdate.missed_call_unresolved = '0';
                    }

                    if (eventName === 'message.sent' && currentUnreadEmailValue !== '0') {
                        propertiesToUpdate[UNREAD_EMAIL_PROPERTY] = '0';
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

            integrationLogger.info(
                {
                    event: eventName,
                    messageId,
                    contactId,
                    totalDeals: deals.length,
                    updatedDeals,
                    skippedDeals,
                    targetValue,
                },
                'Finished Aircall SMS deal tags sync',
            );
        } catch (error) {
            integrationLogger.error(
                { ...getErrorContext(error), event: eventName, messageId, externalNumber, targetValue },
                'Aircall SMS deal tags sync failed',
            );
            throw error;
        }
    }
}
