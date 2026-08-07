import { AircallHttpClient, HubSpotClient } from '@halliance/api-clients';
import { aircallLogger, getErrorContext, hubspotLogger, integrationLogger } from '@config/logger';
import { DedupeLockService } from '@shared/infrastructure/locks/dedupe-lock.service';
import { normalizePhoneForAircallSearch } from '@shared/utils/phone-normalization';

export type SyncAircallOwnerToHubSpotPayload = {
    callId?: string | number | null;
    rawDigits?: string | null;
};

export class SyncAircallOwnerToHubSpotUseCase {
    constructor(
        private readonly hubspotClient: HubSpotClient,
        private readonly aircallHttpClient: AircallHttpClient,
        private readonly dedupeLockService: DedupeLockService,
    ) {}

    async execute(payload: SyncAircallOwnerToHubSpotPayload): Promise<void> {
        const callId = payload.callId == null ? '' : String(payload.callId).trim();
        const rawDigits = payload.rawDigits?.trim() || '';

        if (!callId || !rawDigits) {
            integrationLogger.warn({ payload }, 'Aircall owner sync skipped because callId or rawDigits is missing');
            return;
        }

        const normalizedPhone = normalizePhoneForAircallSearch(rawDigits);
        if (!normalizedPhone) {
            integrationLogger.warn({ callId, rawDigits }, 'Aircall owner sync skipped because phone normalization failed');
            return;
        }

        try {
            integrationLogger.info({ callId, phone: normalizedPhone.display }, 'Starting Aircall owner sync to HubSpot');

            const conversationResult = await this.aircallHttpClient.findConversationsByPhone(normalizedPhone.searchTerm);
            if (!conversationResult.ok) {
                throw new Error(`Failed to fetch Aircall conversations for ${normalizedPhone.searchTerm}: ${conversationResult.error}`);
            }

            const conversation = conversationResult.data.data?.getAircallWorkspaceConversations?.items?.[0];
            const contactId = conversation?.externalEntity?.entity?.extracts?.[0]?.externalID?.trim() || '';
            const ownerEmail = conversation?.assigned?.to?.entity?.email?.trim() || '';

            if (!contactId) {
                aircallLogger.info({ callId, phone: normalizedPhone.display, searchTerm: normalizedPhone.searchTerm }, 'No HubSpot external contact id found in Aircall conversation');
                return;
            }

            if (!ownerEmail) {
                aircallLogger.info({ callId, contactId }, 'No assigned owner email found in Aircall conversation');
                return;
            }

            const userSearchResult = await this.hubspotClient.searchUsersByEmail(ownerEmail);
            if (!userSearchResult.ok) {
                throw new Error(`Failed to search HubSpot user by email ${ownerEmail}: ${userSearchResult.error}`);
            }

            const ownerId = userSearchResult.data.results?.[0]?.properties?.hubspot_owner_id?.trim() || '';
            if (!ownerId) {
                hubspotLogger.info({ ownerEmail }, 'No HubSpot owner id found for email');
                return;
            }

            if (await this.dedupeLockService.isLocked('hubspot-to-aircall', contactId, ownerId)) {
                integrationLogger.info({ callId, contactId, ownerId }, 'Aircall owner sync skipped because a recent mirrored sync lock exists');
                return;
            }

            const contactResult = await this.hubspotClient.getContact(contactId, ['hubspot_owner_id']);
            if (!contactResult.ok) {
                throw new Error(`Failed to fetch HubSpot contact ${contactId}: ${contactResult.error}`);
            }

            const currentOwnerId = contactResult.data.properties?.hubspot_owner_id?.trim() || '';
            if (currentOwnerId === ownerId) {
                integrationLogger.info({ callId, contactId, ownerId }, 'HubSpot contact already has the requested owner, skipping update');
                return;
            }

            await this.dedupeLockService.lock('aircall-to-hubspot', contactId, ownerId);

            const updateResult = await this.hubspotClient.updateContact(contactId, {
                hubspot_owner_id: ownerId,
            });

            if (!updateResult.ok) {
                throw new Error(`Failed to update HubSpot contact ${contactId}: ${updateResult.error}`);
            }

            integrationLogger.info({ callId, contactId, ownerId, ownerEmail }, 'Aircall owner synced to HubSpot successfully');
        } catch (error) {
            integrationLogger.error({ ...getErrorContext(error), callId, rawDigits }, 'Aircall owner sync to HubSpot failed');
            throw error;
        }
    }
}
