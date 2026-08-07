import { HubSpotClient } from '@halliance/api-clients';
import { aircallLogger, getErrorContext, hubspotLogger, integrationLogger } from '@config/logger';
import { DealUpdateLockService } from '@shared/infrastructure/locks/deal-update-lock.service';
import { buildHubSpotPhoneSearchFormats, normalizePhoneForAircallSearch } from '@shared/utils/phone-normalization';

export type SyncAircallCallDealTagsPayload = {
    event?: string | null;
    callId?: number | null;
    direction?: string | null;
    status?: string | null;
    missedCallReason?: string | null;
    rawDigits?: string | null;
};

type CallDealTagValue = '0' | '1';
type DealTagUpdateProperties = Record<string, string>;
type DealProperties = Record<string, string | null | undefined>;

const TOUCHES_COUNT_PROPERTY = 'touches_count';
const UNREAD_EMAIL_PROPERTY = 'unread_email_unresolved';

export class SyncAircallCallDealTagsUseCase {
    constructor(
        private readonly hubspotClient: HubSpotClient,
        private readonly dealUpdateLockService: DealUpdateLockService,
    ) {}

    private resolveTargetValue(
        eventName: string, 
        status: string | null, 
        direction: string | null, 
        missed_call_reason: string | null
    ): CallDealTagValue | null {
        if (eventName !== 'call.ended' || status !== 'done') {
            return null;
        }

        if (direction === 'outbound') {
            return '0';
        }

        if (direction === 'inbound') {
            return missed_call_reason === null ? '0' : '1';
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

    async execute(payload: SyncAircallCallDealTagsPayload): Promise<void> {
        const eventName = payload.event?.trim() || '';
        const callId = payload.callId ?? null;
        const status = payload.status?.trim() || '';
        const direction = payload.direction?.trim() || '';
        const missedCallReason = payload.missedCallReason?.trim() || null;
        const rawDigits = payload.rawDigits?.trim() || '';

        const targetValue = this.resolveTargetValue(eventName, status, direction, missedCallReason);
        if (!targetValue) {
            aircallLogger.info({ event: eventName, callId }, 'Skipping unsupported Aircall Call event');
            return;
        }

        if (!rawDigits) {
            aircallLogger.warn({ event: eventName, callId }, 'Skipping Aircall Call sync because raw_digits is empty');
            return;
        }

        const normalizedPhone = normalizePhoneForAircallSearch(rawDigits);
        if (!normalizedPhone) {
            aircallLogger.warn({ event: eventName, callId }, 'Skipping Aircall Call sync because phone normalization failed');
            return;
        }

        try {
            const phoneSearchFormats = buildHubSpotPhoneSearchFormats(normalizedPhone);
            const shouldIncrementTouches = targetValue === '0';

            integrationLogger.info(
                {
                    event: eventName,
                    callId,
                    rawDigits,
                    normalizedPhone: normalizedPhone.display,
                    additionalPhones: phoneSearchFormats.additionalPhones,
                    targetValue,
                },
                'Starting Aircall Call deal tags sync',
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
                hubspotLogger.warn({ event: eventName, callId, phone: normalizedPhone.display }, 'No HubSpot contact found for Call phone');
                return;
            }

            const contact = contactsResult.data.results[0];
            const contactId = contact.id?.trim() || '';
            if (!contactId) {
                hubspotLogger.warn({ event: eventName, callId, phone: normalizedPhone.display }, 'HubSpot contact id is empty, skipping');
                return;
            }

            if (totalContacts > 1 || contactsResult.data.results.length > 1) {
                hubspotLogger.warn(
                    {
                        event: eventName,
                        callId,
                        phone: normalizedPhone.display,
                        totalContacts,
                        selectedContactId: contactId,
                        selectedCreatedAt: contact.properties?.createdate ?? contact.createdAt ?? null,
                    },
                    'Multiple HubSpot contacts found for Call phone, selected the oldest contact',
                );
            }

            const deals = [];
            let after = '';

            do {
                const dealsResult = await this.hubspotClient.searchDealsByAssociatedContact(contactId, {
                    limit: 100,
                    ...(after ? { after } : {}),
                    properties: ['missed_call_unresolved', 'unread_sms_unresolved', UNREAD_EMAIL_PROPERTY, TOUCHES_COUNT_PROPERTY],
                });

                if (!dealsResult.ok) {
                    throw new Error(`Failed to search HubSpot deals by contact ${contactId}: ${dealsResult.error}`);
                }

                deals.push(...dealsResult.data.results);
                after = dealsResult.data.paging?.next?.after?.trim() || '';
            } while (after);

            if (!deals.length) {
                hubspotLogger.warn({ event: eventName, callId, contactId }, 'No HubSpot deals found for contact, skipping');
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
                        'missed_call_unresolved',
                        'unread_sms_unresolved',
                        UNREAD_EMAIL_PROPERTY,
                        TOUCHES_COUNT_PROPERTY,
                    ]);
                    if (!latestDealResult.ok) {
                        throw new Error(`Failed to fetch HubSpot deal ${dealId}: ${latestDealResult.error}`);
                    }

                    const latestDealProperties = latestDealResult.data.properties as DealProperties;
                    const currentMissedCallValue = latestDealProperties.missed_call_unresolved?.trim() || '';
                    const currentUnreadSmsValue = latestDealProperties.unread_sms_unresolved?.trim() || '';
                    const currentUnreadEmailValue = latestDealProperties[UNREAD_EMAIL_PROPERTY]?.trim() || '';

                    const propertiesToUpdate: DealTagUpdateProperties = {};

                    if (currentMissedCallValue !== targetValue) {
                        propertiesToUpdate.missed_call_unresolved = targetValue;
                    }

                    if (targetValue === '0' && currentUnreadSmsValue !== '0') {
                        propertiesToUpdate.unread_sms_unresolved = '0';
                    }

                    if (targetValue === '0' && currentUnreadEmailValue !== '0') {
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
                    callId,
                    contactId,
                    totalDeals: deals.length,
                    updatedDeals,
                    skippedDeals,
                    targetValue,
                },
                'Finished Aircall Call deal tags sync',
            );
        } catch (error) {
            integrationLogger.error(
                { ...getErrorContext(error), event: eventName, callId, rawDigits, targetValue },
                'Aircall Call deal tags sync failed',
            );
            throw error;
        }
    }
}
