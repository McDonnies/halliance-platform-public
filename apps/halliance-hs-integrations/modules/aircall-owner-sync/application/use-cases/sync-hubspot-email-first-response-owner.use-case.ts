import { HubSpotClient } from '@halliance/api-clients';
import { getErrorContext, hubspotLogger, integrationLogger } from '@config/logger';
import { AircallFirstResponseStateService } from '@shared/infrastructure/locks/aircall-first-response-state.service';
import { QueueService } from '@shared/infrastructure/queue/queue';

export type SyncHubSpotEmailFirstResponseOwnerPayload = {
    emailId?: string | number | null;
    subscriptionType?: string | null;
    objectTypeId?: string | null;
    dealLookupRetryCount?: number | null;
};

type DealProperties = Record<string, string | null | undefined>;

const EMAIL_DIRECTION_OUTGOING = 'EMAIL';
const FIRST_RESPONSE_PENDING_PROPERTY = 'aircall_first_response_pending';
const FIRST_RESPONSE_OWNER_ID_PROPERTY = 'aircall_first_response_owner_id';
const HUBSPOT_OWNER_ID_PROPERTY = 'hubspot_owner_id';

export class SyncHubSpotEmailFirstResponseOwnerUseCase {
    private readonly dealLookupRetryDelayMs = Number(process.env.AIRCALL_FIRST_RESPONSE_DEAL_LOOKUP_RETRY_DELAY_MS ?? 30000);
    private readonly maxDealLookupRetries = Number(process.env.AIRCALL_FIRST_RESPONSE_MAX_DEAL_LOOKUP_RETRIES ?? 10);

    constructor(
        private readonly hubspotClient: HubSpotClient,
        private readonly aircallFirstResponseStateService: AircallFirstResponseStateService,
        private readonly queueService: QueueService,
    ) {}

    private async scheduleRetry(
        payload: SyncHubSpotEmailFirstResponseOwnerPayload,
        contactId: string,
        reason: 'no-deals' | 'pending-not-ready',
    ): Promise<void> {
        const currentRetryCount = payload.dealLookupRetryCount == null
            ? 0
            : Number(payload.dealLookupRetryCount) || 0;

        if (currentRetryCount >= this.maxDealLookupRetries) {
            integrationLogger.warn(
                {
                    emailId: payload.emailId == null ? '' : String(payload.emailId).trim(),
                    contactId,
                    retryCount: currentRetryCount,
                    maxRetries: this.maxDealLookupRetries,
                    reason,
                },
                'HubSpot email first response owner retries are exhausted, giving up',
            );
            return;
        }

        await this.queueService.add(
            'sync-owner-hubspot-email-first-response',
            {
                ...payload,
                dealLookupRetryCount: currentRetryCount + 1,
            },
            { delay: this.dealLookupRetryDelayMs },
        );

        integrationLogger.info(
            {
                emailId: payload.emailId == null ? '' : String(payload.emailId).trim(),
                contactId,
                retryCount: currentRetryCount + 1,
                maxRetries: this.maxDealLookupRetries,
                retryDelayMs: this.dealLookupRetryDelayMs,
                reason,
            },
            'Scheduled retry for HubSpot email first response owner sync',
        );
    }

    async execute(payload: SyncHubSpotEmailFirstResponseOwnerPayload): Promise<void> {
        const emailId = payload.emailId == null ? '' : String(payload.emailId).trim();

        if (!emailId) {
            integrationLogger.warn({ payload }, 'HubSpot email first response owner sync skipped because emailId is missing');
            return;
        }

        try {
            const emailResult = await this.hubspotClient.getEmailContent(emailId);
            if (!emailResult.ok) {
                throw new Error(`Failed to fetch HubSpot email ${emailId}: ${emailResult.error}`);
            }

            const direction = emailResult.data.properties?.hs_email_direction?.trim() || '';
            if (direction !== EMAIL_DIRECTION_OUTGOING) {
                hubspotLogger.info({ emailId, direction }, 'Skipping HubSpot email because it is not an outgoing agent email');
                return;
            }

            const fromEmail = emailResult.data.properties?.hs_email_from_email?.trim().toLowerCase() || '';
            if (!fromEmail) {
                hubspotLogger.warn({ emailId }, 'HubSpot email does not have hs_email_from_email, skipping first response owner sync');
                return;
            }

            const userSearchResult = await this.hubspotClient.searchUsersByEmail(fromEmail);
            if (!userSearchResult.ok) {
                throw new Error(`Failed to search HubSpot user by email ${fromEmail}: ${userSearchResult.error}`);
            }

            const ownerId = userSearchResult.data.results?.[0]?.properties?.hubspot_owner_id?.trim() || '';
            if (!ownerId) {
                hubspotLogger.warn({ emailId, fromEmail }, 'HubSpot user was not found by hs_email_from_email, skipping first response owner sync');
                return;
            }

            const associatedContactsResult = await this.hubspotClient.getAssociatedObjectContacts('emails', emailId);
            if (!associatedContactsResult.ok) {
                throw new Error(`Failed to fetch associated contacts for HubSpot email ${emailId}: ${associatedContactsResult.error}`);
            }

            const contactIds = (associatedContactsResult.data.results || [])
                .map((item) => String(item.toObjectId ?? '').trim())
                .filter(Boolean);

            if (!contactIds.length) {
                hubspotLogger.info({ emailId }, 'HubSpot email has no associated contacts, skipping first response owner sync');
                return;
            }

            for (const contactId of contactIds) {
                const hasPendingState = await this.aircallFirstResponseStateService.hasPending(contactId);
                if (!hasPendingState) {
                    integrationLogger.info(
                        { emailId, contactId, ownerId },
                        'Skipping HubSpot email first response owner sync because there is no pending missed call state',
                    );
                    continue;
                }

                const claimResult = await this.aircallFirstResponseStateService.claim(contactId, {
                    sourceId: emailId,
                });
                if (claimResult !== 'owned') {
                    integrationLogger.info(
                        { emailId, contactId, ownerId },
                        'Skipping HubSpot email first response owner sync because another agent already claimed the owner retry flow',
                    );
                    continue;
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
                        ],
                    });

                    if (!dealsResult.ok) {
                        throw new Error(`Failed to search HubSpot deals by contact ${contactId}: ${dealsResult.error}`);
                    }

                    deals.push(...dealsResult.data.results);
                    after = dealsResult.data.paging?.next?.after?.trim() || '';
                } while (after);

                if (!deals.length) {
                    await this.scheduleRetry(payload, contactId, 'no-deals');
                    continue;
                }

                let updatedDeals = 0;
                let skippedDeals = 0;
                let hasPendingDeal = false;
                let hasLockedOwner = false;

                for (const deal of deals) {
                    const dealId = deal.id?.trim() || '';
                    const dealProperties = deal.properties as DealProperties;
                    const firstResponseOwnerId = dealProperties[FIRST_RESPONSE_OWNER_ID_PROPERTY]?.trim() || '';
                    const isPending = dealProperties[FIRST_RESPONSE_PENDING_PROPERTY]?.trim() === '1';

                    if (firstResponseOwnerId) {
                        hasLockedOwner = true;
                    }

                    if (isPending) {
                        hasPendingDeal = true;
                    }

                    if (!dealId || firstResponseOwnerId || !isPending) {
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
                        throw new Error(`Failed to update HubSpot deal ${dealId} first response owner from email: ${updateResult.error}`);
                    }

                    updatedDeals += 1;
                }

                if (updatedDeals === 0 && hasLockedOwner) {
                    await this.aircallFirstResponseStateService.clear(contactId);
                    integrationLogger.info(
                        { emailId, contactId, ownerId, totalDeals: deals.length, updatedDeals, skippedDeals },
                        'Skipped HubSpot email first response owner sync because owner is already locked',
                    );
                    continue;
                }

                if (updatedDeals === 0 && !hasLockedOwner && !hasPendingDeal) {
                    await this.scheduleRetry(payload, contactId, 'pending-not-ready');
                    continue;
                }

                if (updatedDeals > 0) {
                    const contactUpdateResult = await this.hubspotClient.updateContact(contactId, {
                        [HUBSPOT_OWNER_ID_PROPERTY]: ownerId,
                    });

                    if (!contactUpdateResult.ok) {
                        throw new Error(`Failed to update HubSpot contact ${contactId} first response owner from email: ${contactUpdateResult.error}`);
                    }

                    await this.aircallFirstResponseStateService.clear(contactId);
                }

                integrationLogger.info(
                    { emailId, contactId, ownerId, totalDeals: deals.length, updatedDeals, skippedDeals },
                    'Finished HubSpot email first response owner sync',
                );
            }
        } catch (error) {
            integrationLogger.error({ ...getErrorContext(error), emailId }, 'HubSpot email first response owner sync failed');
            throw error;
        }
    }
}
