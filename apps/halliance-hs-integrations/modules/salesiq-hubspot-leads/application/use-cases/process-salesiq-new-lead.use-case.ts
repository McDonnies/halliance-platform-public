import {
    type HubSpotContactResponse,
    HubSpotClient,
    type ZohoSalesIqConversationSummary,
    type ZohoSalesIqConversationMessage,
    ZohoSalesIqClient,
} from '@halliance/api-clients';
import { getErrorContext, salesIqHubSpotLeadsLogger } from '@config/logger';
import { buildHubSpotPhoneSearchFormats } from '@shared/utils/phone-normalization';
import { FormatSalesIqTranscriptUseCase } from './format-salesiq-transcript.use-case';
import type { SalesIqWebhookPayload } from './salesiq-webhook.types';

type ResolvedPayload = {
    visitorId: string;
    conversationId: string | null;
    appId: string | null;
    eventTime: number;
    entityType: string | null;
    attenderId: string | null;
    brand: string | null;
    phone: string | null;
    email: string | null;
    firstName: string | null;
    lastName: string | null;
    managerEmail: string | null;
};

type HubSpotContactIdentity = {
    id: string;
    properties: HubSpotContactResponse['properties'];
};

type HubSpotDealIdentity = {
    id: string;
    properties: Record<string, string | null | undefined>;
};

const DEFAULT_CHAT_ID_PROPERTY = 'salesiq_chat_id';
const HUBSPOT_NOTE_TO_DEAL_ASSOCIATION_TYPE_ID = 214;
// Placeholders: the real pipeline and stage ids are account-specific.
const HUBSPOT_SALESIQ_DEAL_PIPELINE_ID = '1000000000';
const HUBSPOT_SALESIQ_DEAL_STAGE_ID = '2000000000';
const SALESIQ_TRANSCRIPT_PAGE_LIMIT = 99;
const SALESIQ_CONVERSATION_LIST_PAGE_LIMIT = 99;
const SALESIQ_CONVERSATION_LIST_MAX_PAGES = 5;
const SALESIQ_CONVERSATION_LOOKBACK_MS = 10 * 24 * 60 * 60 * 1000;
const SALESIQ_APP_ID_TO_BRAND: Record<string, string> = {
    '1158927000000569003': ';45905797',
    '1158927000000052046': ';0',
    '1158927000000002238': ';45926561',
    '1158927000000959001': ';46614619',
};

export class ProcessSalesIqNewLeadUseCase {
    private readonly chatIdPropertyName: string;

    constructor(
        private readonly hubspotClient: HubSpotClient,
        private readonly zohoSalesIqClient: ZohoSalesIqClient,
    private readonly formatSalesIqTranscriptUseCase: FormatSalesIqTranscriptUseCase,
    ) {
        this.chatIdPropertyName = DEFAULT_CHAT_ID_PROPERTY;
    }

    async execute(payload: SalesIqWebhookPayload): Promise<void> {
        if ((payload.event?.trim() || '') !== 'visitor.updated') {
            salesIqHubSpotLeadsLogger.info({ event: payload.event ?? null }, 'Ignoring unsupported SalesIQ webhook event');
            return;
        }

        const resolvedPayload = this.resolvePayload(payload);
        if (!resolvedPayload.phone && !resolvedPayload.email) {
            salesIqHubSpotLeadsLogger.info(
                { visitorId: resolvedPayload.visitorId, entityId: payload.entity_id ?? null },
                'Skipping SalesIQ lead because phone and email are both missing',
            );
            return;
        }

        resolvedPayload.conversationId = await this.resolveConversationId(resolvedPayload);
        if (!resolvedPayload.conversationId) {
            salesIqHubSpotLeadsLogger.info(
                {
                    visitorId: resolvedPayload.visitorId,
                    managerEmail: resolvedPayload.managerEmail,
                    appId: resolvedPayload.appId,
                    entityType: resolvedPayload.entityType,
                },
                'Skipping SalesIQ lead because no matching conversation was found',
            );
            return;
        }

        salesIqHubSpotLeadsLogger.info(
            {
                conversationId: resolvedPayload.conversationId,
                visitorId: resolvedPayload.visitorId,
                email: resolvedPayload.email,
                phone: resolvedPayload.phone,
                managerEmail: resolvedPayload.managerEmail,
            },
            'Starting SalesIQ lead sync to HubSpot',
        );

        try {
            const ownerId = await this.resolveHubSpotOwnerId(resolvedPayload.managerEmail);
            const contact = await this.getOrCreateContact(resolvedPayload, ownerId);
            const deal = await this.getOrCreateDeal(resolvedPayload, contact.id, ownerId);
            await this.ensureDealContactAssociation(deal.id, contact.id);
            await this.createConversationNote(deal.id, resolvedPayload);

            salesIqHubSpotLeadsLogger.info(
                {
                    conversationId: resolvedPayload.conversationId,
                    hubspotContactId: contact.id,
                    hubspotDealId: deal.id,
                    managerEmail: resolvedPayload.managerEmail,
                    ownerId,
                },
                'Completed SalesIQ lead sync to HubSpot',
            );
        } catch (error) {
            salesIqHubSpotLeadsLogger.error(
                {
                    ...getErrorContext(error),
                    conversationId: resolvedPayload.conversationId,
                    visitorId: resolvedPayload.visitorId,
                    email: resolvedPayload.email,
                    phone: resolvedPayload.phone,
                },
                'SalesIQ lead sync to HubSpot failed',
            );
            throw error;
        }
    }

    private resolvePayload(payload: SalesIqWebhookPayload): ResolvedPayload {
        const entity = payload.entity ?? {};
        const visitorName = this.normalize(entity.name) ?? this.normalize(entity.last_name);
        const splitName = this.splitFullName(visitorName);
        const visitorId = this.resolveVisitorId(payload);

        if (!visitorId) {
            throw new Error('SalesIQ webhook does not contain a visitor id');
        }

        return {
            visitorId,
            conversationId: null,
            appId: this.normalize(payload.app_id),
            eventTime: this.resolveEventTimestamp(payload.event_time),
            entityType: this.normalize(entity.type) ?? this.normalize(payload.entity_type),
            attenderId: this.normalize(entity.modifier?.id),
            brand: this.resolveBrand(payload.app_id),
            phone: this.normalizeUsPhone(entity.phone),
            email: this.normalize(entity.email_id)?.toLowerCase() ?? null,
            firstName: splitName.firstName,
            lastName: splitName.lastName,
            managerEmail: this.normalize(entity.modifier?.email_id)?.toLowerCase() ?? null,
        };
    }

    private resolveVisitorId(payload: SalesIqWebhookPayload): string {
        const entity = payload.entity ?? {};
        const entityType = this.normalize(entity.type)?.toLowerCase();
        const email = this.normalize(entity.email_id);
        const entityId = this.normalize(entity.id);

        if (entityType === 'contact' && email) {
            if (!entityId) {
                throw new Error('SalesIQ contact email update webhook does not contain entity.id or entity.lead.id');
            }

            return entityId ?? '';
        }

        return entityId ?? this.normalize(payload.entity_id) ?? '';
    }

    private async resolveConversationId(payload: ResolvedPayload): Promise<string | null> {
        const candidates = await this.listConversationCandidates(payload);
        if (!candidates.length) {
            return null;
        }

        const sortedCandidates = [...candidates].sort(
            (left, right) => this.resolveConversationTimestamp(right) - this.resolveConversationTimestamp(left),
        );

        for (const candidate of sortedCandidates) {
            const candidateId = this.normalize(candidate.id);
            if (!candidateId) {
                continue;
            }

            const detailsResult = await this.zohoSalesIqClient.getConversationDetails(candidateId);
            if (!detailsResult.ok) {
                throw new Error(
                    `Failed to fetch SalesIQ conversation details for ${candidateId}: ${detailsResult.error}`,
                );
            }

            const candidateVisitorId = this.normalize(detailsResult.data.data.visitor?.id);
            if (candidateVisitorId !== payload.visitorId) {
                continue;
            }

            salesIqHubSpotLeadsLogger.info(
                {
                    conversationId: candidateId,
                    visitorId: payload.visitorId,
                    managerEmail: payload.managerEmail,
                },
                'Resolved SalesIQ conversation id for visitor',
            );

            return candidateId;
        }

        return null;
    }

    private async listConversationCandidates(payload: ResolvedPayload): Promise<ZohoSalesIqConversationSummary[]> {
        const conversationsById = new Map<string, ZohoSalesIqConversationSummary>();
        const updatedFromTime = Math.max(0, payload.eventTime - SALESIQ_CONVERSATION_LOOKBACK_MS);

        for (let page = 1; page <= SALESIQ_CONVERSATION_LIST_MAX_PAGES; page += 1) {
            const listResult = await this.zohoSalesIqClient.listConversations({
                app_id: payload.appId ?? undefined,
                sort_by: 'updated_time',
                updated_from_time: updatedFromTime,
                updated_till_time: payload.eventTime,
                page,
                limit: SALESIQ_CONVERSATION_LIST_PAGE_LIMIT,
            });
            if (!listResult.ok) {
                throw new Error(
                    `Failed to list SalesIQ conversations for visitor ${payload.visitorId}: ${listResult.error}`,
                );
            }

            const pageData = Array.isArray(listResult.data.data) ? listResult.data.data : [];
            for (const conversation of pageData) {
                const conversationId = this.normalize(conversation.id);
                if (!conversationId || conversationsById.has(conversationId)) {
                    continue;
                }

                conversationsById.set(conversationId, conversation);
            }

            if (!pageData.length || pageData.length < SALESIQ_CONVERSATION_LIST_PAGE_LIMIT) {
                break;
            }
        }

        salesIqHubSpotLeadsLogger.info(
            {
                visitorId: payload.visitorId,
                managerEmail: payload.managerEmail,
                appId: payload.appId,
                updatedFromTime,
                updatedTillTime: payload.eventTime,
                candidatesScanned: conversationsById.size,
            },
            'Loaded SalesIQ conversation candidates for last 3 days',
        );

        return [...conversationsById.values()];
    }

    private async resolveHubSpotOwnerId(managerEmail: string | null): Promise<string | null> {
        if (!managerEmail) {
            return null;
        }

        const userSearchResult = await this.hubspotClient.searchUsersByEmail(managerEmail);
        if (!userSearchResult.ok) {
            throw new Error(`Failed to search HubSpot user by email ${managerEmail}: ${userSearchResult.error}`);
        }

        const ownerId = userSearchResult.data.results?.[0]?.properties?.hubspot_owner_id?.trim() || '';
        if (!ownerId) {
            salesIqHubSpotLeadsLogger.info({ managerEmail }, 'No HubSpot owner id found for SalesIQ manager email');
            return null;
        }

        return ownerId;
    }

    private async getOrCreateContact(
        payload: ResolvedPayload,
        ownerId: string | null,
    ): Promise<HubSpotContactIdentity> {
        const conversationId = this.requireConversationId(payload);
        const existingContact = await this.findExistingContact(payload);
        if (existingContact) {
            const updates = this.buildContactUpdates(existingContact.properties, payload, ownerId);
            if (Object.keys(updates).length > 0) {
                const updateResult = await this.hubspotClient.updateContact(existingContact.id, updates);
                if (!updateResult.ok) {
                    throw new Error(`Failed to update HubSpot contact ${existingContact.id}: ${updateResult.error}`);
                }

                salesIqHubSpotLeadsLogger.info(
                    { contactId: existingContact.id, propertyKeys: Object.keys(updates) },
                    'Updated existing HubSpot contact for SalesIQ lead',
                );

                return {
                    id: updateResult.data.id,
                    properties: updateResult.data.properties,
                };
            }

            return existingContact;
        }

        const createProperties = this.compactProperties({
            [this.chatIdPropertyName]: conversationId,
            ...(payload.brand ? { hs_all_assigned_business_unit_ids: payload.brand } : {}),
            ...(payload.email ? { email: payload.email } : {}),
            ...(payload.phone ? { phone: payload.phone } : {}),
            ...(payload.firstName ? { firstname: payload.firstName } : {}),
            ...(payload.lastName ? { lastname: payload.lastName } : {}),
            ...(ownerId ? { hubspot_owner_id: ownerId } : {}),
        });

        if (!Object.keys(createProperties).length) {
            throw new Error(`Unable to derive HubSpot contact properties for SalesIQ conversation ${conversationId}`);
        }

        const createContactResult = await this.hubspotClient.createContact({ properties: createProperties });
        if (!createContactResult.ok) {
            throw new Error(
                `Failed to create HubSpot contact for SalesIQ conversation ${conversationId}: ${createContactResult.error}`,
            );
        }

        salesIqHubSpotLeadsLogger.info(
            { conversationId, contactId: createContactResult.data.id },
            'Created HubSpot contact for SalesIQ lead',
        );

        return {
            id: createContactResult.data.id,
            properties: createContactResult.data.properties,
        };
    }

    private async findExistingContact(payload: ResolvedPayload): Promise<HubSpotContactIdentity | null> {
        const conversationId = this.requireConversationId(payload);
        const byChatIdResult = await this.hubspotClient.searchContactsByProperty(
            this.chatIdPropertyName,
            conversationId,
            [
                this.chatIdPropertyName,
                'email',
                'phone',
                'firstname',
                'lastname',
                'hubspot_owner_id',
            ],
        );
        if (!byChatIdResult.ok) {
            throw new Error(
                `Failed to search HubSpot contact by ${this.chatIdPropertyName} ${conversationId}: ${byChatIdResult.error}`,
            );
        }

        const byChatId = byChatIdResult.data.results[0];
        if (byChatId) {
            salesIqHubSpotLeadsLogger.info(
                { conversationId, contactId: byChatId.id },
                'Matched existing HubSpot contact by salesiq_chat_id for SalesIQ lead',
            );
            return { id: byChatId.id, properties: byChatId.properties };
        }

        if (payload.email) {
            const byEmailResult = await this.hubspotClient.searchContactsByProperty('email', payload.email, [
                this.chatIdPropertyName,
                'email',
                'phone',
                'firstname',
                'lastname',
                'hubspot_owner_id',
            ]);
            if (!byEmailResult.ok) {
                throw new Error(`Failed to search HubSpot contact by email ${payload.email}: ${byEmailResult.error}`);
            }

            const byEmail = byEmailResult.data.results[0];
            if (byEmail) {
                salesIqHubSpotLeadsLogger.info(
                    { conversationId, contactId: byEmail.id, email: payload.email },
                    'Matched existing HubSpot contact by email for SalesIQ lead',
                );
                return { id: byEmail.id, properties: byEmail.properties };
            }
        }

        if (payload.phone) {
            const phoneSearchFormats = buildHubSpotPhoneSearchFormats({
                display: payload.phone,
                digits: payload.phone.replace(/\D/g, ''),
                searchTerm: payload.phone.replace(/\D/g, ''),
            });
            const byPhoneResult = await this.hubspotClient.searchContactsByPhone(
                phoneSearchFormats.primaryPhone,
                phoneSearchFormats.additionalPhones,
            );
            if (!byPhoneResult.ok) {
                throw new Error(`Failed to search HubSpot contact by phone ${payload.phone}: ${byPhoneResult.error}`);
            }

            const byPhone = byPhoneResult.data.results[0];
            if (byPhone) {
                salesIqHubSpotLeadsLogger.info(
                    { conversationId, contactId: byPhone.id, phone: payload.phone },
                    'Matched existing HubSpot contact by phone for SalesIQ lead',
                );
                return { id: byPhone.id, properties: byPhone.properties };
            }
        }

        return null;
    }

    private buildContactUpdates(
        properties: HubSpotContactResponse['properties'],
        payload: ResolvedPayload,
        ownerId: string | null,
    ): Record<string, string> {
        const conversationId = this.requireConversationId(payload);
        return this.compactProperties({
            ...((this.normalize(properties.salesiq_chat_id) !== conversationId)
                ? { [this.chatIdPropertyName]: conversationId }
                : {}),
            ...(!this.normalize((properties as Record<string, string | null | undefined>).hs_all_assigned_business_unit_ids) && payload.brand
                ? { hs_all_assigned_business_unit_ids: payload.brand }
                : {}),
            ...(!this.normalize(properties.email) && payload.email ? { email: payload.email } : {}),
            ...(!this.normalize(properties.phone) && payload.phone ? { phone: payload.phone } : {}),
            ...(!this.normalize(properties.firstname) && payload.firstName ? { firstname: payload.firstName } : {}),
            ...(!this.normalize(properties.lastname) && payload.lastName ? { lastname: payload.lastName } : {}),
            ...((ownerId && this.normalize(properties.hubspot_owner_id) !== ownerId) ? { hubspot_owner_id: ownerId } : {}),
        });
    }

    private async getOrCreateDeal(
        payload: ResolvedPayload,
        contactId: string,
        ownerId: string | null,
    ): Promise<HubSpotDealIdentity> {
        const conversationId = this.requireConversationId(payload);
        const searchDealResult = await this.hubspotClient.searchObjects('deals', {
            filterGroups: [
                {
                    filters: [
                        {
                            propertyName: this.chatIdPropertyName,
                            operator: 'EQ',
                            value: conversationId,
                        },
                    ],
                },
            ],
            properties: ['dealname', 'hubspot_owner_id', this.chatIdPropertyName],
            limit: 1,
        });
        if (!searchDealResult.ok) {
            throw new Error(
                `Failed to search HubSpot deal by ${this.chatIdPropertyName}=${conversationId}: ${searchDealResult.error}`,
            );
        }

        const existingDeal = searchDealResult.data.results[0];
        if (existingDeal) {
            const dealUpdates = this.compactProperties({
                ...(existingDeal.properties[this.chatIdPropertyName] !== conversationId
                    ? { [this.chatIdPropertyName]: conversationId }
                    : {}),
                ...((ownerId && this.normalize(existingDeal.properties.hubspot_owner_id) !== ownerId)
                    ? { hubspot_owner_id: ownerId }
                    : {}),
            });

            if (Object.keys(dealUpdates).length > 0) {
                const updateResult = await this.hubspotClient.updateObject(
                    'deals',
                    existingDeal.id,
                    dealUpdates,
                );
                if (!updateResult.ok) {
                    throw new Error(`Failed to update HubSpot deal ${existingDeal.id}: ${updateResult.error}`);
                }

                salesIqHubSpotLeadsLogger.info(
                    { conversationId, dealId: existingDeal.id, propertyKeys: Object.keys(dealUpdates) },
                    'Updated existing HubSpot deal for SalesIQ lead',
                );

                return {
                    id: updateResult.data.id,
                    properties: updateResult.data.properties,
                };
            }

            return {
                id: existingDeal.id,
                properties: existingDeal.properties,
            };
        }

        const createDealResult = await this.hubspotClient.createDeal({
            properties: this.compactProperties({
                dealname: `Live chat ${conversationId}`,
                pipeline: HUBSPOT_SALESIQ_DEAL_PIPELINE_ID,
                dealstage: HUBSPOT_SALESIQ_DEAL_STAGE_ID,
                ...(payload.brand ? { hs_all_assigned_business_unit_ids: payload.brand } : {}),
                [this.chatIdPropertyName]: conversationId,
                ...(ownerId ? { hubspot_owner_id: ownerId } : {}),
            }),
        });
        if (!createDealResult.ok) {
            throw new Error(
                `Failed to create HubSpot deal for SalesIQ conversation ${conversationId}: ${createDealResult.error}`,
            );
        }

        salesIqHubSpotLeadsLogger.info(
            { conversationId, dealId: createDealResult.data.id, contactId },
            'Created HubSpot deal for SalesIQ lead',
        );

        return {
            id: createDealResult.data.id,
            properties: createDealResult.data.properties,
        };
    }

    private async ensureDealContactAssociation(dealId: string, contactId: string): Promise<void> {
        const associationResult = await this.hubspotClient.associateObjectsDefault(
            'deals',
            dealId,
            'contacts',
            contactId,
        );
        if (!associationResult.ok) {
            throw new Error(`Failed to associate HubSpot deal ${dealId} with contact ${contactId}: ${associationResult.error}`);
        }
    }

    private async createConversationNote(dealId: string, payload: ResolvedPayload): Promise<void> {
        const conversationId = this.requireConversationId(payload);
        const messages = await this.loadConversationMessages(conversationId);
        const noteBody = this.formatSalesIqTranscriptUseCase.execute({
            fallbackManagerEmail: payload.managerEmail,
            messages,
        });

        if (!noteBody.trim()) {
            salesIqHubSpotLeadsLogger.info(
                { conversationId, dealId },
                'Skipping HubSpot note creation because SalesIQ transcript is empty',
            );
            return;
        }

        const createNoteResult = await this.hubspotClient.createNote({
            body: noteBody,
            associations: [
                {
                    to: { id: dealId },
                    types: [
                        {
                            associationCategory: 'HUBSPOT_DEFINED',
                            associationTypeId: HUBSPOT_NOTE_TO_DEAL_ASSOCIATION_TYPE_ID,
                        },
                    ],
                },
            ],
        });
        if (!createNoteResult.ok) {
            throw new Error(`Failed to create HubSpot note for deal ${dealId}: ${createNoteResult.error}`);
        }

        salesIqHubSpotLeadsLogger.info(
            { conversationId, dealId, noteId: createNoteResult.data.id },
            'Created HubSpot note with SalesIQ transcript',
        );
    }

    private async loadConversationMessages(conversationId: string): Promise<ZohoSalesIqConversationMessage[]> {
        const allMessages: ZohoSalesIqConversationMessage[] = [];
        let toTime: string | undefined;

        while (true) {
            const conversationMessagesResult = await this.zohoSalesIqClient.getConversationMessages(conversationId, {
                limit: SALESIQ_TRANSCRIPT_PAGE_LIMIT,
                to_time: toTime,
            });
            if (!conversationMessagesResult.ok) {
                throw new Error(
                    `Failed to fetch SalesIQ conversation messages for ${conversationId}: ${conversationMessagesResult.error}`,
                );
            }

            const pageMessages = Array.isArray(conversationMessagesResult.data.data)
                ? conversationMessagesResult.data.data
                : [];

            if (!pageMessages.length) {
                break;
            }

            allMessages.push(...pageMessages);

            if (!conversationMessagesResult.data.more_data_available) {
                break;
            }

            const oldestTimestamp = pageMessages
                .map((message) => Number(message.time))
                .filter((timestamp) => Number.isFinite(timestamp) && timestamp > 0)
                .sort((left, right) => left - right)[0];

            if (!oldestTimestamp) {
                break;
            }

            toTime = String(oldestTimestamp - 1);
        }

        return this.deduplicateConversationMessages(allMessages);
    }

    private deduplicateConversationMessages(messages: ZohoSalesIqConversationMessage[]): ZohoSalesIqConversationMessage[] {
        const messagesById = new Map<string, ZohoSalesIqConversationMessage>();

        for (const message of messages) {
            const messageId = this.normalize(message.id) ?? `${message.sequence_id}:${message.time}`;
            if (!messagesById.has(messageId)) {
                messagesById.set(messageId, message);
            }
        }

        return [...messagesById.values()];
    }

    private splitFullName(fullName: string | null): { firstName: string | null; lastName: string | null } {
        if (!fullName) {
            return { firstName: null, lastName: null };
        }

        const parts = fullName.split(/\s+/).filter(Boolean);
        if (!parts.length) {
            return { firstName: null, lastName: null };
        }

        return {
            firstName: parts[0] ?? null,
            lastName: parts.length > 1 ? parts.slice(1).join(' ') : null,
        };
    }

    private compactProperties(properties: Record<string, string | null | undefined>): Record<string, string> {
        return Object.fromEntries(
            Object.entries(properties).filter((entry): entry is [string, string] => Boolean(entry[1]?.trim())),
        );
    }

    private normalize(value: string | null | undefined): string | null {
        const normalized = value?.trim();
        return normalized ? normalized : null;
    }

    private resolveConversationTimestamp(conversation: ZohoSalesIqConversationSummary): number {
        return Math.max(
            this.toTimestamp(conversation.updated_time),
            this.toTimestamp(conversation.end_time),
            this.toTimestamp(conversation.attended_time),
            this.toTimestamp(conversation.start_time),
        );
    }

    private toTimestamp(value: string | null | undefined): number {
        const normalized = this.normalize(value);
        if (!normalized) {
            return 0;
        }

        const timestamp = Number(normalized);
        return Number.isFinite(timestamp) ? timestamp : 0;
    }

    private resolveEventTimestamp(value: string | null | undefined): number {
        const timestamp = this.toTimestamp(value);
        return timestamp > 0 ? timestamp : Date.now();
    }

    private requireConversationId(payload: ResolvedPayload): string {
        if (!payload.conversationId) {
            throw new Error(`SalesIQ conversation id was not resolved for visitor ${payload.visitorId}`);
        }

        return payload.conversationId;
    }

    private normalizeUsPhone(value: string | null | undefined): string | null {
        const normalized = this.normalize(value);
        if (!normalized) {
            return null;
        }

        const digits = normalized.replace(/\D/g, '');
        if (digits.length === 10) {
            return `+1${digits}`;
        }

        if (digits.length === 11 && digits.startsWith('1')) {
            return `+${digits}`;
        }

        return null;
    }

    private resolveBrand(appId: string | null | undefined): string | null {
        const normalizedAppId = this.normalize(appId);
        if (!normalizedAppId) {
            return null;
        }

        return SALESIQ_APP_ID_TO_BRAND[normalizedAppId] ?? null;
    }
}
