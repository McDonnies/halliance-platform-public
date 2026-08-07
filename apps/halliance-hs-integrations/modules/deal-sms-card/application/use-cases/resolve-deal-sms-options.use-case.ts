import { HubSpotClient } from '@halliance/api-clients';
import type { HubSpotContactResponse } from '@halliance/api-clients';
import { normalizePhoneForAircallSearch } from '@shared/utils/phone-normalization';
import { DealSmsCardError } from '../deal-sms-card.errors';
import type { DealSmsOption } from '../../domain/deal-sms-card.types';
import { dealSmsCardLogger } from '../../shared/deal-sms-card.logger';

function readContactProperty(contact: HubSpotContactResponse, propertyName: string): string {
    const properties = contact.properties as Record<string, string | null | undefined>;
    return properties[propertyName]?.trim() || '';
}

export class ResolveDealSmsOptionsUseCase {
    constructor(private readonly hubspotClient: HubSpotClient) {}

    async execute(dealId: string): Promise<DealSmsOption[]> {
        const normalizedDealId = dealId.trim();
        if (!normalizedDealId) {
            throw new DealSmsCardError('dealId is required', 400);
        }

        const associationsResult = await this.hubspotClient.getAssociatedContacts(normalizedDealId);
        if (!associationsResult.ok) {
            throw new DealSmsCardError(
                `Failed to load associated contacts for deal ${normalizedDealId}: ${associationsResult.error}`,
                associationsResult.status || 502,
            );
        }

        const contactIds = [...new Set(
            (associationsResult.data.results || [])
                .map((association) => String(association.toObjectId || '').trim())
                .filter(Boolean),
        )];

        if (!contactIds.length) {
            dealSmsCardLogger.info({ dealId: normalizedDealId }, 'No contacts are associated with deal for SMS options');
            return [];
        }

        const contactResults = await Promise.all(
            contactIds.map((contactId) => this.hubspotClient.getContact(contactId, ['phone', 'mobilephone', 'firstname', 'lastname', 'email'])),
        );

        const optionsByPhone = new Map<string, DealSmsOption>();

        contactResults.forEach((contactResult, index) => {
            const contactId = contactIds[index];

            if (!contactResult.ok) {
                throw new DealSmsCardError(
                    `Failed to load HubSpot contact ${contactId}: ${contactResult.error}`,
                    contactResult.status || 502,
                );
            }

            for (const option of this.buildOptions(contactId, contactResult.data)) {
                if (!optionsByPhone.has(option.value)) {
                    optionsByPhone.set(option.value, option);
                }
            }
        });

        const options = [...optionsByPhone.values()].sort((left, right) => left.label.localeCompare(right.label));

        dealSmsCardLogger.info(
            {
                dealId: normalizedDealId,
                contactCount: contactIds.length,
                optionCount: options.length,
            },
            'Resolved SMS phone options for deal',
        );

        return options;
    }

    private buildOptions(contactId: string, contact: HubSpotContactResponse): DealSmsOption[] {
        const firstName = readContactProperty(contact, 'firstname');
        const lastName = readContactProperty(contact, 'lastname');
        const fullName = `${firstName} ${lastName}`.trim();
        const email = readContactProperty(contact, 'email');
        const personLabel = fullName || email || `Contact ${contactId}`;
        const phoneProperties = [
            { name: 'phone', value: readContactProperty(contact, 'phone') },
            { name: 'mobilephone', value: readContactProperty(contact, 'mobilephone') },
        ];

        return phoneProperties.flatMap(({ name, value }) => {
            if (!value) {
                return [];
            }

            const normalizedPhone = normalizePhoneForAircallSearch(value);
            if (!normalizedPhone) {
                dealSmsCardLogger.warn(
                    {
                        contactId,
                        property: name,
                        phone: value,
                    },
                    'Skipping HubSpot contact phone because normalization failed',
                );
                return [];
            }

            return [{
                value: normalizedPhone.display,
                label: `${personLabel} (${normalizedPhone.display})`,
                contactId,
            }];
        });
    }
}
