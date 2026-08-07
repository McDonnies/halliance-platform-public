import { AircallClient, AircallHttpClient, HubSpotClient } from '@halliance/api-clients';
import { aircallLogger, getErrorContext, hubspotLogger, integrationLogger } from '@config/logger';
import { DedupeLockService } from '@shared/infrastructure/locks/dedupe-lock.service';
import { normalizePhoneForAircallSearch } from '@shared/utils/phone-normalization';

export type SyncHubSpotOwnerToAircallPayload = {
    contactId?: string | number | null;
    ownerId?: string | number | null;
    propertyName?: string | null;
    subscriptionType?: string | null;
};

export type SyncHubSpotOwnerToAircallResult = {
    status: 'synced' | 'skipped';
};

type AircallConversationCandidate = {
    conversationId: string;
    currentAssignedEmail: string;
};

type AssignConversationOutcome = 'synced' | 'skipped';
type DealProperties = Record<string, string | null | undefined>;

const FIRST_RESPONSE_OWNER_ID_PROPERTY = 'aircall_first_response_owner_id';
const HUBSPOT_OWNER_ID_PROPERTY = 'hubspot_owner_id';

export class SyncHubSpotOwnerToAircallUseCase {
    constructor(
        private readonly hubspotClient: HubSpotClient,
        private readonly aircallClient: AircallClient,
        private readonly aircallHttpClient: AircallHttpClient,
        private readonly dedupeLockService: DedupeLockService,
    ) {}

    private buildActivityBody(ownerName: string, contactName: string, phone: string): string {
        const normalizedOwnerName = ownerName.trim() || 'Unknown owner';
        const normalizedContactName = contactName.trim() || 'Unknown contact';
        const normalizedPhone = phone.trim() || 'Unknown phone';

        return `Owner ${normalizedOwnerName} is set for Aircall contact ${normalizedContactName} ${normalizedPhone}`;
    }

    private async fetchAssociatedDeals(
        contactId: string,
        properties: string[],
    ) {
        const deals = [];
        let after = '';

        do {
            const dealsResult = await this.hubspotClient.searchDealsByAssociatedContact(contactId, {
                limit: 100,
                ...(after ? { after } : {}),
                properties,
            });

            if (!dealsResult.ok) {
                throw new Error(`Failed to search HubSpot deals by contact ${contactId}: ${dealsResult.error}`);
            }

            deals.push(...dealsResult.data.results);
            after = dealsResult.data.paging?.next?.after?.trim() || '';
        } while (after);

        return deals;
    }

    private async enforceLockedFirstResponseOwner(
        contactId: string,
        ownerId: string,
    ): Promise<{ status: 'continue' | 'skip'; lockedOwnerId?: string }> {
        const deals = await this.fetchAssociatedDeals(contactId, [FIRST_RESPONSE_OWNER_ID_PROPERTY, HUBSPOT_OWNER_ID_PROPERTY]);

        const lockedOwnerIds = [...new Set(
            deals
                .map((deal) => ((deal.properties as DealProperties)[FIRST_RESPONSE_OWNER_ID_PROPERTY]?.trim() || ''))
                .filter(Boolean),
        )];

        if (!lockedOwnerIds.length) {
            return { status: 'continue' };
        }

        if (lockedOwnerIds.length > 1) {
            integrationLogger.warn(
                { contactId, ownerId, lockedOwnerIds, totalDeals: deals.length },
                'HubSpot owner sync skipped because associated deals have conflicting first response owner locks',
            );
            return { status: 'skip' };
        }

        const lockedOwnerId = lockedOwnerIds[0];
        if (lockedOwnerId === ownerId) {
            return { status: 'continue', lockedOwnerId };
        }

        await this.dedupeLockService.lock('hubspot-contact-self-update', contactId, lockedOwnerId);
        await this.dedupeLockService.lock('hubspot-to-aircall', contactId, lockedOwnerId);

        const updateResult = await this.hubspotClient.updateContact(contactId, {
            [HUBSPOT_OWNER_ID_PROPERTY]: lockedOwnerId,
        });

        if (!updateResult.ok) {
            throw new Error(`Failed to restore locked HubSpot contact owner ${contactId}: ${updateResult.error}`);
        }

        integrationLogger.info(
            { contactId, ownerId, lockedOwnerId, totalDeals: deals.length },
            'Restored locked first response owner on HubSpot contact and skipped owner sync to Aircall',
        );

        return { status: 'skip', lockedOwnerId };
    }

    private async createDealActivities(
        contactId: string,
        ownerId: string,
        ownerName: string,
        contactName: string,
        phone: string,
    ): Promise<void> {
        const deals = await this.fetchAssociatedDeals(contactId, ['hs_object_id']);

        if (!deals.length) {
            integrationLogger.info({ contactId, ownerId }, 'No HubSpot deals found for contact, skipping owner sync activity creation');
            return;
        }

        const body = this.buildActivityBody(ownerName, contactName, phone);
        let createdNotes = 0;

        for (const deal of deals) {
            const dealId = deal.id?.trim() || '';
            if (!dealId) {
                continue;
            }

            const noteResult = await this.hubspotClient.createDealOwnerSyncActivity({
                contactId,
                dealId,
                body,
                ownerId,
            });

            if (!noteResult.ok) {
                throw new Error(`Failed to create HubSpot note for deal ${dealId}: ${noteResult.error}`);
            }

            createdNotes += 1;
        }

        integrationLogger.info({ contactId, ownerId, createdNotes, totalDeals: deals.length }, 'HubSpot owner sync activities created successfully');
    }

    private async assignConversationWithRetry(
        conversationId: string,
        agentId: string,
        contactId: string,
        ownerEmail: string,
    ): Promise<AssignConversationOutcome> {
        const assignResult = await this.aircallHttpClient.assignConversation(conversationId, agentId);
        if (!assignResult.ok) {
            throw new Error(`Failed to assign Aircall conversation ${conversationId}: ${assignResult.error}`);
        }

        const assignData = assignResult.data.data?.assignAircallWorkspaceConversation;
        const typename = assignData?.__typename;
        const message = assignData?.message || '';

        if (typename === 'AircallWorkspaceConversation') {
            integrationLogger.info({ contactId, conversationId, agentId, ownerEmail }, 'Aircall conversation owner synced successfully');
            return 'synced';
        }

        if (message === 'CONVERSATION_USER_ALREADY_ASSIGNED') {
            integrationLogger.info({ contactId, conversationId, agentId, ownerEmail }, 'Aircall conversation already assigned to this user');
            return 'skipped';
        }

        if (message === 'CONVERSATION_CLOSED') {
            integrationLogger.warn({ contactId, conversationId, agentId, ownerEmail }, 'Aircall conversation is closed, reopening before retry');

            const reopenResult = await this.aircallHttpClient.reopenConversation(conversationId);
            if (!reopenResult.ok) {
                throw new Error(`Failed to reopen Aircall conversation ${conversationId}: ${reopenResult.error}`);
            }

            const reopenData = reopenResult.data.data?.reopenAircallWorkspaceConversation;
            const reopenTypename = reopenData?.__typename;
            const reopenMessage = reopenData?.message || '';

            if (reopenTypename !== 'AircallWorkspaceConversation') {
                throw new Error(reopenMessage || `Unexpected Aircall reopen response type: ${reopenTypename || 'unknown'}`);
            }

            integrationLogger.info(
                { contactId, conversationId, agentId, ownerEmail, status: reopenData?.status || null },
                'Aircall conversation reopened successfully, retrying owner assignment',
            );

            const retryAssignResult = await this.aircallHttpClient.assignConversation(conversationId, agentId);
            if (!retryAssignResult.ok) {
                throw new Error(`Failed to assign Aircall conversation ${conversationId} after reopen: ${retryAssignResult.error}`);
            }

            const retryAssignData = retryAssignResult.data.data?.assignAircallWorkspaceConversation;
            const retryTypename = retryAssignData?.__typename;
            const retryMessage = retryAssignData?.message || '';

            if (retryTypename === 'AircallWorkspaceConversation') {
                integrationLogger.info(
                    { contactId, conversationId, agentId, ownerEmail },
                    'Aircall conversation owner synced successfully after reopen',
                );
                return 'synced';
            }

            if (retryMessage === 'CONVERSATION_USER_ALREADY_ASSIGNED') {
                integrationLogger.info(
                    { contactId, conversationId, agentId, ownerEmail },
                    'Aircall conversation already assigned to this user after reopen',
                );
                return 'skipped';
            }

            throw new Error(retryMessage || `Unexpected Aircall assign-after-reopen response type: ${retryTypename || 'unknown'}`);
        }

        throw new Error(message || `Unexpected Aircall assign response type: ${typename || 'unknown'}`);
    }

    async execute(payload: SyncHubSpotOwnerToAircallPayload): Promise<SyncHubSpotOwnerToAircallResult> {
        const contactId = payload.contactId == null ? '' : String(payload.contactId).trim();
        const ownerId = payload.ownerId == null ? '' : String(payload.ownerId).trim();

        if (!contactId || !ownerId) {
            integrationLogger.warn({ payload }, 'Owner sync skipped because contactId or ownerId is missing');
            return { status: 'skipped' };
        }

        try {
            integrationLogger.info({ contactId, ownerId }, 'Starting HubSpot owner sync to Aircall');

            if (await this.dedupeLockService.isLocked('aircall-to-hubspot', contactId, ownerId)) {
                integrationLogger.info({ contactId, ownerId }, 'HubSpot owner sync skipped because a recent mirrored sync lock exists');
                return { status: 'skipped' };
            }

            const lockCheck = await this.enforceLockedFirstResponseOwner(contactId, ownerId);
            if (lockCheck.status === 'skip') {
                return { status: 'skipped' };
            }

            const contactResult = await this.hubspotClient.getContact(contactId, ['phone', 'firstname', 'lastname']);
            if (!contactResult.ok) {
                throw new Error(`Failed to fetch HubSpot contact ${contactId}: ${contactResult.error}`);
            }

            const contact = contactResult.data;
            const phone = contact.properties?.phone?.trim() || '';
            const contactName = [contact.properties?.firstname?.trim() || '', contact.properties?.lastname?.trim() || '']
                .filter(Boolean)
                .join(' ');

            if (!phone) {
                hubspotLogger.info({ contactId }, 'Contact phone is empty, skipping');
                return { status: 'skipped' };
            }

            const normalizedPhone = normalizePhoneForAircallSearch(phone);
            if (!normalizedPhone) {
                hubspotLogger.info({ contactId, phone }, 'Contact phone is invalid for Aircall search, skipping');
                return { status: 'skipped' };
            }

            const ownerResult = await this.hubspotClient.getOwnerById(ownerId);
            if (!ownerResult.ok) {
                throw new Error(`Failed to fetch HubSpot owner ${ownerId}: ${ownerResult.error}`);
            }

            const ownerEmail = ownerResult.data.email?.trim() || '';
            if (!ownerEmail) {
                hubspotLogger.info({ contactId, ownerId }, 'HubSpot owner email is empty, skipping');
                return { status: 'skipped' };
            }

            const ownerName = [ownerResult.data.firstName?.trim() || '', ownerResult.data.lastName?.trim() || '']
                .filter(Boolean)
                .join(' ');

            const conversationResult = await this.aircallHttpClient.findConversationsByPhone(normalizedPhone.searchTerm);
            if (!conversationResult.ok) {
                throw new Error(`Failed to fetch Aircall conversations for ${normalizedPhone.searchTerm}: ${conversationResult.error}`);
            }

            const conversations: AircallConversationCandidate[] =
                conversationResult.data.data?.getAircallWorkspaceConversations?.items
                    ?.map((item) => ({
                        conversationId: item.ID?.trim() || '',
                        currentAssignedEmail: item.assigned?.to?.entity?.email?.trim() || '',
                    }))
                    .filter((item) => Boolean(item.conversationId)) || [];

            if (!conversations.length) {
                aircallLogger.info({ contactId, phone: normalizedPhone.display, searchTerm: normalizedPhone.searchTerm }, 'No Aircall conversation found for phone');
                return { status: 'skipped' };
            }

            const userResult = await this.aircallClient.getUserByEmail(ownerEmail);
            if (!userResult.ok) {
                throw new Error(`Failed to fetch Aircall user ${ownerEmail}: ${userResult.error}`);
            }

            const agentIdValue = userResult.data.user?.id;
            const agentId = agentIdValue == null ? '' : String(agentIdValue).trim();
            if (!agentId) {
                aircallLogger.info({ ownerEmail }, 'Aircall agent was not found');
                return { status: 'skipped' };
            }

            await this.dedupeLockService.lock('hubspot-to-aircall', contactId, ownerId);

            let syncedCount = 0;
            let skippedCount = 0;

            for (const conversation of conversations) {
                const { conversationId, currentAssignedEmail } = conversation;

                if (currentAssignedEmail && currentAssignedEmail.toLowerCase() === ownerEmail.toLowerCase()) {
                    integrationLogger.info(
                        { contactId, conversationId, ownerEmail },
                        'Aircall conversation already has the requested owner, skipping update',
                    );
                    skippedCount += 1;
                    continue;
                }

                const outcome = await this.assignConversationWithRetry(conversationId, agentId, contactId, ownerEmail);
                if (outcome === 'synced') {
                    syncedCount += 1;
                    continue;
                }

                skippedCount += 1;
            }

            integrationLogger.info(
                { contactId, ownerId, ownerEmail, totalConversations: conversations.length, syncedCount, skippedCount },
                'Finished HubSpot owner sync to Aircall for all conversations',
            );

            if (syncedCount > 0) {
                await this.createDealActivities(contactId, ownerId, ownerName, contactName, phone);
            }

            return { status: syncedCount > 0 ? 'synced' : 'skipped' };
        } catch (error) {
            integrationLogger.error({ ...getErrorContext(error), contactId, ownerId }, 'HubSpot owner sync to Aircall failed');
            throw error;
        }
    }
}
