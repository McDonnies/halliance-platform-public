import { AircallHttpClient, HubSpotClient } from '@halliance/api-clients';
import { aircallLogger, getErrorContext, hubspotLogger, integrationLogger } from '@config/logger';
import { AircallAiCallMarkerService } from '@shared/infrastructure/locks/aircall-ai-call-marker.service';
import { AircallFirstResponseStateService } from '@shared/infrastructure/locks/aircall-first-response-state.service';
import { QueueService } from '@shared/infrastructure/queue/queue';
import { buildHubSpotPhoneSearchFormats, normalizePhoneForAircallSearch } from '@shared/utils/phone-normalization';

export type SyncAircallFirstResponseOwnerPayload = {
    event?: string | null;
    sourceId?: string | number | null;
    callUuid?: string | null;
    rawDigits?: string | null;
    direction?: string | null;
    status?: string | null;
    missedCallReason?: string | null;
    ownerEmail?: string | null;
    ownerAircallUserId?: string | number | null;
    dealLookupRetryCount?: number | null;
};

type DealProperties = Record<string, string | null | undefined>;

const FIRST_RESPONSE_PENDING_PROPERTY = 'aircall_first_response_pending';
const FIRST_RESPONSE_OWNER_ID_PROPERTY = 'aircall_first_response_owner_id';
const MISSED_CALL_ENTRYPOINT_PROPERTY = 'aircall_missed_call_entrypoint';
const HUBSPOT_OWNER_ID_PROPERTY = 'hubspot_owner_id';

export class SyncAircallFirstResponseOwnerUseCase {
    private readonly dealLookupRetryDelayMs = Number(process.env.AIRCALL_FIRST_RESPONSE_DEAL_LOOKUP_RETRY_DELAY_MS ?? 30000);
    private readonly maxDealLookupRetries = Number(process.env.AIRCALL_FIRST_RESPONSE_MAX_DEAL_LOOKUP_RETRIES ?? 10);

    constructor(
        private readonly hubspotClient: HubSpotClient,
        private readonly aircallHttpClient: AircallHttpClient,
        private readonly aircallAiCallMarkerService: AircallAiCallMarkerService,
        private readonly aircallFirstResponseStateService: AircallFirstResponseStateService,
        private readonly queueService: QueueService,
    ) {}

    private isMissedInboundCall(payload: {
        eventName: string;
        status: string;
        direction: string;
        missedCallReason: string | null;
    }): boolean {
        return (
            payload.eventName === 'call.ended' &&
            payload.status === 'done' &&
            payload.direction === 'inbound' &&
            payload.missedCallReason !== null
        );
    }

    private isFirstResponseAttempt(payload: {
        eventName: string;
        status: string;
        direction: string;
        missedCallReason: string | null;
    }): boolean {
        return (
            payload.eventName === 'message.sent' ||
            (
                payload.eventName === 'call.ended' &&
                payload.status === 'done' &&
                (payload.direction === 'outbound' || (payload.direction === 'inbound' && payload.missedCallReason === null))
            )
        );
    }

    private isPending(value: string | null | undefined): boolean {
        return value?.trim() === '1';
    }

    private isMissedCallEntrypoint(value: string | null | undefined): boolean {
        return value?.trim() === '1';
    }

    private isMissedCallEntrypointDisabled(value: string | null | undefined): boolean {
        return value?.trim() === '0';
    }

    private async retryWhenDealsUnavailable(
        payload: SyncAircallFirstResponseOwnerPayload,
        contactId: string,
    ): Promise<boolean> {
        const currentRetryCount = payload.dealLookupRetryCount == null
            ? 0
            : Number(payload.dealLookupRetryCount) || 0;

        if (currentRetryCount >= this.maxDealLookupRetries) {
            integrationLogger.warn(
                {
                    event: payload.event?.trim() || '',
                    sourceId: payload.sourceId == null ? '' : String(payload.sourceId).trim(),
                    contactId,
                    retryCount: currentRetryCount,
                    maxRetries: this.maxDealLookupRetries,
                },
                'HubSpot deals were not found after all first response owner retries, giving up',
            );
            return false;
        }

        await this.queueService.add(
            'sync-owner-aircall-first-response',
            {
                ...payload,
                dealLookupRetryCount: currentRetryCount + 1,
            },
            { delay: this.dealLookupRetryDelayMs },
        );

        integrationLogger.info(
            {
                event: payload.event?.trim() || '',
                sourceId: payload.sourceId == null ? '' : String(payload.sourceId).trim(),
                contactId,
                retryCount: currentRetryCount + 1,
                maxRetries: this.maxDealLookupRetries,
                retryDelayMs: this.dealLookupRetryDelayMs,
            },
            'No HubSpot deals found for first response owner sync, scheduled retry',
        );

        return true;
    }

    private async retryWhenPendingDealUnavailable(
        payload: SyncAircallFirstResponseOwnerPayload,
        contactId: string,
    ): Promise<void> {
        const currentRetryCount = payload.dealLookupRetryCount == null
            ? 0
            : Number(payload.dealLookupRetryCount) || 0;

        if (currentRetryCount >= this.maxDealLookupRetries) {
            integrationLogger.warn(
                {
                    event: payload.event?.trim() || '',
                    sourceId: payload.sourceId == null ? '' : String(payload.sourceId).trim(),
                    contactId,
                    retryCount: currentRetryCount,
                    maxRetries: this.maxDealLookupRetries,
                },
                'Pending first response state was not materialized on HubSpot deals after all retries, giving up',
            );
            return;
        }

        await this.queueService.add(
            'sync-owner-aircall-first-response',
            {
                ...payload,
                dealLookupRetryCount: currentRetryCount + 1,
            },
            { delay: this.dealLookupRetryDelayMs },
        );

        integrationLogger.info(
            {
                event: payload.event?.trim() || '',
                sourceId: payload.sourceId == null ? '' : String(payload.sourceId).trim(),
                contactId,
                retryCount: currentRetryCount + 1,
                maxRetries: this.maxDealLookupRetries,
                retryDelayMs: this.dealLookupRetryDelayMs,
            },
            'Pending first response state is not visible on HubSpot deals yet, scheduled retry',
        );
    }

    private isAiAnsweredInboundCall(payload: {
        eventName: string;
        status: string;
        direction: string;
        isAiAnsweredCall: boolean;
    }): boolean {
        return (
            payload.eventName === 'call.ended' &&
            payload.status === 'done' &&
            payload.direction === 'inbound' &&
            payload.isAiAnsweredCall
        );
    }

    private isVoicemailLeftEntrypoint(eventName: string): boolean {
        return eventName === 'call.voicemail_left';
    }

    private async resolveOwnerEmail(
        payload: SyncAircallFirstResponseOwnerPayload,
        normalizedPhoneSearchTerm: string,
    ): Promise<string> {
        const payloadOwnerEmail = payload.ownerEmail?.trim() || '';
        if (payloadOwnerEmail) {
            return payloadOwnerEmail;
        }

        const conversationResult = await this.aircallHttpClient.findConversationsByPhone(normalizedPhoneSearchTerm);
        if (!conversationResult.ok) {
            throw new Error(`Failed to fetch Aircall conversations for ${normalizedPhoneSearchTerm}: ${conversationResult.error}`);
        }

        return conversationResult.data.data?.getAircallWorkspaceConversations?.items?.[0]
            ?.assigned?.to?.entity?.email?.trim() || '';
    }

    private async resolveHubSpotOwnerId(
        payload: SyncAircallFirstResponseOwnerPayload,
        normalizedPhoneSearchTerm: string,
    ): Promise<string> {
        const ownerEmail = await this.resolveOwnerEmail(payload, normalizedPhoneSearchTerm);
        if (!ownerEmail) {
            return '';
        }

        const userSearchResult = await this.hubspotClient.searchUsersByEmail(ownerEmail);
        if (!userSearchResult.ok) {
            throw new Error(`Failed to search HubSpot user by email ${ownerEmail}: ${userSearchResult.error}`);
        }

        return userSearchResult.data.results?.[0]?.properties?.hubspot_owner_id?.trim() || '';
    }

    async execute(payload: SyncAircallFirstResponseOwnerPayload): Promise<void> {
        const eventName = payload.event?.trim() || '';
        const sourceId = payload.sourceId == null ? '' : String(payload.sourceId).trim();
        const callUuid = payload.callUuid?.trim() || '';
        const rawDigits = payload.rawDigits?.trim() || '';
        const direction = payload.direction?.trim() || '';
        const status = payload.status?.trim() || '';
        const missedCallReason = payload.missedCallReason?.trim() || null;

        if (!rawDigits) {
            integrationLogger.warn({ event: eventName, sourceId }, 'First response owner sync skipped because phone is empty');
            return;
        }

        const normalizedPhone = normalizePhoneForAircallSearch(rawDigits);
        if (!normalizedPhone) {
            integrationLogger.warn({ event: eventName, sourceId, rawDigits }, 'First response owner sync skipped because phone normalization failed');
            return;
        }

        try {
            let isAiAnsweredCall = false;
            if (eventName === 'call.ended' && callUuid) {
                isAiAnsweredCall = await this.aircallAiCallMarkerService.isAiAnswered(callUuid);
            }

            const shouldMarkPending = (
                this.isMissedInboundCall({ eventName, status, direction, missedCallReason }) ||
                this.isAiAnsweredInboundCall({ eventName, status, direction, isAiAnsweredCall }) ||
                this.isVoicemailLeftEntrypoint(eventName)
            );
            const shouldCaptureOwner = this.isFirstResponseAttempt({ eventName, status, direction, missedCallReason });
            if (!shouldMarkPending && !shouldCaptureOwner) {
                aircallLogger.info({ event: eventName, sourceId, direction, status }, 'Skipping unsupported Aircall first response event');
                return;
            }

            const phoneSearchFormats = buildHubSpotPhoneSearchFormats(normalizedPhone);

            const contactsResult = await this.hubspotClient.searchContactsByPhone(
                phoneSearchFormats.primaryPhone,
                phoneSearchFormats.additionalPhones,
            );
            if (!contactsResult.ok) {
                throw new Error(`Failed to search HubSpot contacts by phone ${normalizedPhone.display}: ${contactsResult.error}`);
            }

            const totalContacts = contactsResult.data.total ?? contactsResult.data.results.length;
            if (totalContacts === 0) {
                hubspotLogger.warn({ event: eventName, sourceId, phone: normalizedPhone.display }, 'No HubSpot contact found for first response owner sync');
                return;
            }

            const selectedContact = contactsResult.data.results[0];
            const contactId = selectedContact.id?.trim() || '';
            if (!contactId) {
                hubspotLogger.warn({ event: eventName, sourceId, phone: normalizedPhone.display }, 'HubSpot contact id is empty, skipping');
                return;
            }

            if (totalContacts > 1 || contactsResult.data.results.length > 1) {
                hubspotLogger.warn(
                    {
                        event: eventName,
                        sourceId,
                        phone: normalizedPhone.display,
                        totalContacts,
                        selectedContactId: contactId,
                        selectedCreatedAt: selectedContact.properties?.createdate ?? selectedContact.createdAt ?? null,
                    },
                    'Multiple HubSpot contacts found for first response owner sync, selected the oldest contact',
                );
            }

            if (shouldMarkPending) {
                await this.aircallFirstResponseStateService.markPending(contactId);
            }

            const deals = [];
            let after = '';

            do {
                const dealsResult = await this.hubspotClient.searchDealsByAssociatedContact(contactId, {
                    limit: 100,
                    ...(after ? { after } : {}),
                    properties: [
                        HUBSPOT_OWNER_ID_PROPERTY,
                        FIRST_RESPONSE_PENDING_PROPERTY,
                        FIRST_RESPONSE_OWNER_ID_PROPERTY,
                        MISSED_CALL_ENTRYPOINT_PROPERTY,
                    ],
                });

                if (!dealsResult.ok) {
                    throw new Error(`Failed to search HubSpot deals by contact ${contactId}: ${dealsResult.error}`);
                }

                deals.push(...dealsResult.data.results);
                after = dealsResult.data.paging?.next?.after?.trim() || '';
            } while (after);

            if (!deals.length) {
                const retried = await this.retryWhenDealsUnavailable(payload, contactId);
                if (!retried) {
                    hubspotLogger.warn({ event: eventName, sourceId, contactId }, 'No HubSpot deals found for first response owner sync');
                }
                return;
            }

            if (shouldMarkPending) {
                let updatedDeals = 0;
                let skippedDeals = 0;
                let hasLockedOwner = false;
                let hasEligibleEntrypointDeal = false;
                let hasEntrypointStillPending = false;

                for (const deal of deals) {
                    const dealId = deal.id?.trim() || '';
                    const dealProperties = deal.properties as DealProperties;
                    const firstResponseOwnerId = dealProperties[FIRST_RESPONSE_OWNER_ID_PROPERTY]?.trim() || '';
                    const missedCallEntrypoint = dealProperties[MISSED_CALL_ENTRYPOINT_PROPERTY];

                    if (firstResponseOwnerId) {
                        hasLockedOwner = true;
                    }

                    if (this.isMissedCallEntrypoint(missedCallEntrypoint)) {
                        hasEligibleEntrypointDeal = true;
                    } else if (!this.isMissedCallEntrypointDisabled(missedCallEntrypoint)) {
                        hasEntrypointStillPending = true;
                    }

                    if (!dealId || firstResponseOwnerId || !this.isMissedCallEntrypoint(missedCallEntrypoint)) {
                        skippedDeals += 1;
                        continue;
                    }

                    if (this.isPending(dealProperties[FIRST_RESPONSE_PENDING_PROPERTY])) {
                        skippedDeals += 1;
                        continue;
                    }

                    const updateResult = await this.hubspotClient.updateDeal(dealId, {
                        properties: {
                            [FIRST_RESPONSE_PENDING_PROPERTY]: '1',
                        },
                    });
                    if (!updateResult.ok) {
                        throw new Error(`Failed to mark HubSpot deal ${dealId} as first response pending: ${updateResult.error}`);
                    }

                    updatedDeals += 1;
                }

                integrationLogger.info(
                    {
                        event: eventName,
                        sourceId,
                        contactId,
                        totalDeals: deals.length,
                        updatedDeals,
                        skippedDeals,
                        hasEligibleEntrypointDeal,
                        hasEntrypointStillPending,
                    },
                    'Finished Aircall first response pending sync',
                );

                if (updatedDeals === 0 && hasLockedOwner) {
                    await this.aircallFirstResponseStateService.clear(contactId);
                }

                if (updatedDeals === 0 && !hasEligibleEntrypointDeal && hasEntrypointStillPending) {
                    await this.retryWhenPendingDealUnavailable(payload, contactId);
                    return;
                }

                if (updatedDeals === 0 && !hasEligibleEntrypointDeal && !hasEntrypointStillPending) {
                    await this.aircallFirstResponseStateService.clear(contactId);
                }

                return;
            }

            const hasPendingState = await this.aircallFirstResponseStateService.hasPending(contactId);
            if (!hasPendingState) {
                integrationLogger.info(
                    { event: eventName, sourceId, contactId },
                    'Skipping first response owner sync because there is no pending missed call state',
                );
                return;
            }

            const claimResult = await this.aircallFirstResponseStateService.claim(contactId, {
                ownerEmail: payload.ownerEmail,
                ownerAircallUserId: payload.ownerAircallUserId,
                sourceId: payload.sourceId,
            });
            if (claimResult !== 'owned') {
                integrationLogger.info(
                    { event: eventName, sourceId, contactId, ownerEmail: payload.ownerEmail ?? null, ownerAircallUserId: payload.ownerAircallUserId ?? null },
                    'Skipping first response owner sync because another agent already claimed the owner retry flow',
                );
                return;
            }

            const ownerId = await this.resolveHubSpotOwnerId(payload, normalizedPhone.searchTerm);
            if (!ownerId) {
                hubspotLogger.warn({ event: eventName, sourceId, contactId }, 'No HubSpot owner id found for Aircall first response');
                return;
            }

            let updatedDeals = 0;
            let skippedDeals = 0;
            let shouldUpdateContactOwner = false;
            let hasPendingDeal = false;
            let hasLockedOwner = false;

            for (const deal of deals) {
                const dealId = deal.id?.trim() || '';
                const dealProperties = deal.properties as DealProperties;
                const firstResponseOwnerId = dealProperties[FIRST_RESPONSE_OWNER_ID_PROPERTY]?.trim() || '';
                const isDealPending = this.isPending(dealProperties[FIRST_RESPONSE_PENDING_PROPERTY]);

                if (firstResponseOwnerId) {
                    hasLockedOwner = true;
                }

                if (isDealPending) {
                    hasPendingDeal = true;
                }

                if (!dealId || firstResponseOwnerId || !isDealPending) {
                    skippedDeals += 1;
                    continue;
                }

                const updateResult = await this.hubspotClient.updateDeal(dealId, {
                    properties: {
                        [HUBSPOT_OWNER_ID_PROPERTY]: ownerId,
                        [FIRST_RESPONSE_OWNER_ID_PROPERTY]: ownerId,
                        [FIRST_RESPONSE_PENDING_PROPERTY]: '0',
                    },
                });
                if (!updateResult.ok) {
                    throw new Error(`Failed to update HubSpot deal ${dealId} first response owner: ${updateResult.error}`);
                }

                updatedDeals += 1;
                shouldUpdateContactOwner = true;
            }

            if (updatedDeals === 0 && hasLockedOwner) {
                await this.aircallFirstResponseStateService.clear(contactId);
            }

            if (updatedDeals === 0 && !hasLockedOwner && !hasPendingDeal) {
                await this.retryWhenPendingDealUnavailable(payload, contactId);
                return;
            }

            if (shouldUpdateContactOwner) {
                const contactUpdateResult = await this.hubspotClient.updateContact(contactId, {
                    [HUBSPOT_OWNER_ID_PROPERTY]: ownerId,
                });
                if (!contactUpdateResult.ok) {
                    throw new Error(`Failed to update HubSpot contact ${contactId} first response owner: ${contactUpdateResult.error}`);
                }
            }

            if (updatedDeals > 0) {
                await this.aircallFirstResponseStateService.clear(contactId);
            }

            integrationLogger.info(
                { event: eventName, sourceId, contactId, ownerId, totalDeals: deals.length, updatedDeals, skippedDeals },
                'Finished Aircall first response owner sync',
            );
        } catch (error) {
            integrationLogger.error(
                { ...getErrorContext(error), event: eventName, sourceId, rawDigits },
                'Aircall first response owner sync failed',
            );
            throw error;
        }
    }
}
