import { HubSpotClient } from '@halliance/api-clients';
import { getErrorContext, hubspotLogger, integrationLogger } from '@config/logger';
import { DedupeLockService } from '@shared/infrastructure/locks/dedupe-lock.service';
import { SyncHubSpotOwnerToAircallUseCase } from './sync-hubspot-owner-to-aircall.use-case';

export type SyncHubSpotDealOwnerPayload = {
    dealId?: string | number | null;
    ownerId?: string | number | null;
    propertyName?: string | null;
    subscriptionType?: string | null;
};

const FIRST_RESPONSE_OWNER_ID_PROPERTY = 'aircall_first_response_owner_id';
const HUBSPOT_OWNER_ID_PROPERTY = 'hubspot_owner_id';

export class SyncHubSpotDealOwnerUseCase {
    constructor(
        private readonly hubspotClient: HubSpotClient,
        private readonly hubspotOwnerToAircallUseCase: SyncHubSpotOwnerToAircallUseCase,
        private readonly dedupeLockService: DedupeLockService,
    ) {}

    async execute(payload: SyncHubSpotDealOwnerPayload): Promise<void> {
        const dealId = payload.dealId == null ? '' : String(payload.dealId).trim();
        const ownerId = payload.ownerId == null ? '' : String(payload.ownerId).trim();

        if (!dealId || !ownerId) {
            integrationLogger.warn({ payload }, 'Deal owner sync skipped because dealId or ownerId is missing');
            return;
        }

        try {
            integrationLogger.info({ dealId, ownerId }, 'Starting HubSpot deal owner sync');

            const dealResult = await this.hubspotClient.getDealWithContacts(dealId, [
                'hs_object_id',
                HUBSPOT_OWNER_ID_PROPERTY,
                FIRST_RESPONSE_OWNER_ID_PROPERTY,
            ]);
            if (!dealResult.ok) {
                throw new Error(`Failed to fetch HubSpot deal ${dealId}: ${dealResult.error}`);
            }

            const lockedOwnerId = dealResult.data.properties?.[FIRST_RESPONSE_OWNER_ID_PROPERTY]?.trim() || '';
            const contactId =
                dealResult.data.associations?.contacts?.results?.[0]?.id?.trim() || '';

            if (lockedOwnerId && lockedOwnerId !== ownerId) {
                const revertDealResult = await this.hubspotClient.updateDeal(dealId, {
                    properties: {
                        [HUBSPOT_OWNER_ID_PROPERTY]: lockedOwnerId,
                    },
                });

                if (!revertDealResult.ok) {
                    throw new Error(`Failed to restore locked HubSpot deal owner ${dealId}: ${revertDealResult.error}`);
                }

                if (contactId) {
                    await this.dedupeLockService.lock('hubspot-contact-self-update', contactId, lockedOwnerId);
                    await this.dedupeLockService.lock('hubspot-to-aircall', contactId, lockedOwnerId);

                    const contactUpdateResult = await this.hubspotClient.updateContact(contactId, {
                        [HUBSPOT_OWNER_ID_PROPERTY]: lockedOwnerId,
                    });

                    if (!contactUpdateResult.ok) {
                        throw new Error(`Failed to restore locked HubSpot contact owner ${contactId}: ${contactUpdateResult.error}`);
                    }
                }

                integrationLogger.info(
                    { dealId, contactId, ownerId, lockedOwnerId },
                    'Restored locked first response owner on HubSpot deal and skipped deal owner sync',
                );
                return;
            }

            if (!contactId) {
                hubspotLogger.info({ dealId }, 'HubSpot deal has no associated contacts, skipping');
                return;
            }

            const contactResult = await this.hubspotClient.getContact(contactId, ['hubspot_owner_id']);
            if (!contactResult.ok) {
                throw new Error(`Failed to fetch HubSpot contact ${contactId}: ${contactResult.error}`);
            }

            const currentOwnerId = contactResult.data.properties?.hubspot_owner_id?.trim() || '';
            if (currentOwnerId !== ownerId) {
                await this.dedupeLockService.lock('hubspot-contact-self-update', contactId, ownerId);
                await this.dedupeLockService.lock('hubspot-to-aircall', contactId, ownerId);

                const updateResult = await this.hubspotClient.updateContact(contactId, {
                    [HUBSPOT_OWNER_ID_PROPERTY]: ownerId,
                });

                if (!updateResult.ok) {
                    throw new Error(`Failed to update HubSpot contact ${contactId}: ${updateResult.error}`);
                }

                integrationLogger.info({ dealId, contactId, ownerId }, 'HubSpot contact owner updated from deal owner');
            } else {
                integrationLogger.info({ dealId, contactId, ownerId }, 'HubSpot contact already has the deal owner');
            }

            await this.hubspotOwnerToAircallUseCase.execute({
                contactId,
                ownerId,
                propertyName: payload.propertyName,
                subscriptionType: payload.subscriptionType,
            });
        } catch (error) {
            integrationLogger.error({ ...getErrorContext(error), dealId, ownerId }, 'HubSpot deal owner sync failed');
            throw error;
        }
    }
}
