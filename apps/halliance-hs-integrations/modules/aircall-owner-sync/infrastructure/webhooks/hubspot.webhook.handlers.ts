import { QueueService } from '@shared/infrastructure/queue/queue';
import { hubspotLogger } from '@config/logger';
import { DedupeLockService } from '@shared/infrastructure/locks/dedupe-lock.service';

type HubSpotWebhookEvent = {
    subscriptionType?: string;
    objectId?: string | number;
    objectTypeId?: string | null;
    propertyName?: string;
    propertyValue?: string | number;
};

export class HubSpotWebhookHandlers {
    private readonly dedupeLockService: DedupeLockService;

    constructor(private readonly queueService: QueueService) {
        this.dedupeLockService = new DedupeLockService(queueService.getRedisConnection());
    }

    async handle(payload: unknown): Promise<void> {
        const events = Array.isArray(payload) ? payload : [payload];

        for (const rawEvent of events) {
            const event = rawEvent as HubSpotWebhookEvent;
            const subscriptionType = event.subscriptionType?.trim() || '';
            const propertyName = event.propertyName?.trim() || '';
            const objectTypeId = event.objectTypeId?.trim() || '';

            if (subscriptionType === 'object.creation' && objectTypeId === '0-49') {
                await this.queueService.add('sync-owner-hubspot-email-first-response', {
                    emailId: event.objectId ?? null,
                    subscriptionType,
                    objectTypeId,
                });

                hubspotLogger.info(
                    {
                        emailId: event.objectId ?? null,
                        subscriptionType,
                        objectTypeId,
                    },
                    'HubSpot email first response owner sync job added to queue',
                );
                continue;
            }

            if (subscriptionType !== 'contact.propertyChange' && subscriptionType !== 'deal.propertyChange') {
                hubspotLogger.info({ subscriptionType }, 'Ignoring unsupported HubSpot subscription type');
                continue;
            }

            if (propertyName !== 'hubspot_owner_id') {
                hubspotLogger.info({ subscriptionType, propertyName }, 'Ignoring unsupported HubSpot property change');
                continue;
            }

            if (subscriptionType === 'contact.propertyChange') {
                const contactId = event.objectId == null ? '' : String(event.objectId).trim();
                const ownerId = event.propertyValue == null ? '' : String(event.propertyValue).trim();

                if (contactId && ownerId && await this.dedupeLockService.isLocked('hubspot-contact-self-update', contactId, ownerId)) {
                    hubspotLogger.info(
                        { contactId, ownerId, propertyName, subscriptionType },
                        'Skipping self-generated HubSpot contact owner webhook',
                    );
                    continue;
                }

                await this.queueService.add('sync-owner-hubspot-to-aircall', {
                    contactId: event.objectId ?? null,
                    ownerId: event.propertyValue ?? null,
                    propertyName,
                    subscriptionType,
                });

                hubspotLogger.info(
                    {
                        contactId: event.objectId ?? null,
                        ownerId: event.propertyValue ?? null,
                        propertyName,
                        subscriptionType,
                    },
                    'HubSpot contact owner sync job added to queue',
                );
                continue;
            }

            hubspotLogger.info(
                {
                    dealId: event.objectId ?? null,
                    ownerId: event.propertyValue ?? null,
                    propertyName,
                    subscriptionType,
                },
                'Disabled: HubSpot deal owner sync to contact owner is temporarily turned off',
            );

            // Disabled on purpose:
            // when hubspot_owner_id is changed manually on a deal in HubSpot,
            // we do not want to mirror that owner to the associated contact anymore.
            // Keep the contact.propertyChange flow active because it is still used by
            // the regular HubSpot -> Aircall owner sync for contacts.
            continue;

            // await this.queueService.add('sync-owner-hubspot-deal', {
            //     dealId: event.objectId ?? null,
            //     ownerId: event.propertyValue ?? null,
            //     propertyName,
            //     subscriptionType,
            // });
        }
    }
}
