import { Client as HubSpotSdkClient } from '@hubspot/api-client';

import type {
  HubSpotAssociationLabelsResponse,
  HubSpotAssociationsResponse,
  HubSpotCallResponse,
  HubSpotContactResponse,
  HubSpotContactSearchRequest,
  HubSpotContactSearchResponse,
  HubSpotCommunicationResponse,
  HubSpotConversationThread,
  HubSpotConversationMessagesResponse,
  HubSpotConversationThreadsResponse,
  HubSpotCreateContactInput,
  HubSpotCreateDealInput,
  HubSpotCreateDealOwnerSyncActivityInput,
  HubSpotCreateNoteInput,
  HubSpotCreateObjectInput,
  HubSpotDealResponse,
  HubSpotDealSearchResponse,
  HubSpotEmailResponse,
  HubSpotGenericObjectProperties,
  HubSpotGenericObjectResponse,
  HubSpotGenericSearchResponse,
  HubSpotLogger,
  HubSpotNoteResponse,
  HubSpotObjectSchema,
  HubSpotObjectSearchRequest,
  HubSpotPipelinesResponse,
  HubSpotObjectUpdateResponse,
  HubSpotOwnerResponse,
  HubSpotQueueResponse,
  HubSpotRequestResult,
  HubSpotTeamsResponse,
  HubSpotTaskResponse,
  HubSpotUserSearchResponse,
  HubSpotUpdateNoteInput,
  HubSpotUpdateDealInput,
} from './types.js';

type HubSpotRequestOptions = {
  path: string;
  method?: string;
  params?: Record<string, string>;
  data?: unknown;
};

type HubSpotRequestBehavior = {
  timeoutMs?: number;
  retryCount?: number;
  retryDelayMs?: number;
  retryStatuses?: number[];
};

type HubSpotSdkRequestOptions = {
  path: string;
  method?: string;
  qs?: Record<string, string>;
  body?: unknown;
  defaultJson?: boolean;
  headers?: Record<string, string>;
};

const CONVERSATIONS_TIMEOUT_MS = 4000;
const CONVERSATIONS_RETRY_DELAY_MS = 1000;
const CONVERSATIONS_RETRY_STATUSES = [429, 502];
const DEFAULT_RETRY_DELAY_MS = 1000;
const DEFAULT_RETRY_STATUSES = [429, 500, 502, 503, 504];
const DEFAULT_RETRY_COUNT = 2;

export class HubSpotClient {
  private readonly api: HubSpotSdkClient;
  private readonly token: string;
  private readonly logger: HubSpotLogger;

  constructor(token = process.env.HUBSPOT_ACCESS_TOKEN ?? '', logger: HubSpotLogger = console) {
    this.token = token.trim();
    this.logger = logger;
    this.api = new HubSpotSdkClient({
      accessToken: this.token,
    });
  }

  isConfigured(): boolean {
    return this.token.length > 0;
  }

  async getAssociatedCommunications(
    objectType: string,
    objectId: string,
  ): Promise<HubSpotRequestResult<HubSpotAssociationsResponse>> {
    return this.request<HubSpotAssociationsResponse>({
      path: `/crm/v4/objects/${encodeURIComponent(objectType)}/${encodeURIComponent(objectId)}/associations/communications`,
    });
  }

  async getAssociatedContacts(dealId: string): Promise<HubSpotRequestResult<HubSpotAssociationsResponse>> {
    return this.request<HubSpotAssociationsResponse>({
      path: `/crm/v4/objects/deals/${encodeURIComponent(dealId)}/associations/contacts`,
    });
  }

  async getAssociatedObjectContacts(
    objectType: string,
    objectId: string,
  ): Promise<HubSpotRequestResult<HubSpotAssociationsResponse>> {
    return this.request<HubSpotAssociationsResponse>({
      path: `/crm/v4/objects/${encodeURIComponent(objectType)}/${encodeURIComponent(objectId)}/associations/contacts`,
    });
  }

  async getAssociatedDeals(
    objectType: string,
    objectId: string,
  ): Promise<HubSpotRequestResult<HubSpotAssociationsResponse>> {
    return this.request<HubSpotAssociationsResponse>({
      path: `/crm/v4/objects/${encodeURIComponent(objectType)}/${encodeURIComponent(objectId)}/associations/deals`,
    });
  }

  async getCommunicationContent(
    communicationId: string,
  ): Promise<HubSpotRequestResult<HubSpotCommunicationResponse>> {
    return this.request<HubSpotCommunicationResponse>({
      path: `/crm/v3/objects/communications/${encodeURIComponent(communicationId)}`,
      params: {
        properties:
          'hs_communication_body,hs_communication_channel_type,hs_createdate,hs_lastmodifieddate,hs_object_id',
      },
    });
  }

  async getAssociatedCalls(
    objectType: string,
    objectId: string,
  ): Promise<HubSpotRequestResult<HubSpotAssociationsResponse>> {
    return this.request<HubSpotAssociationsResponse>({
      path: `/crm/v4/objects/${encodeURIComponent(objectType)}/${encodeURIComponent(objectId)}/associations/calls`,
    });
  }

  async getCallContent(callId: string): Promise<HubSpotRequestResult<HubSpotCallResponse>> {
    return this.request<HubSpotCallResponse>({
      path: `/crm/v3/objects/calls/${encodeURIComponent(callId)}`,
      params: {
        properties:
          'hs_call_body,hs_call_title,hs_call_duration,hs_createdate,hs_lastmodifieddate,hs_object_id',
      },
    });
  }

  async getAssociatedEmails(dealId: string): Promise<HubSpotRequestResult<HubSpotAssociationsResponse>> {
    return this.request<HubSpotAssociationsResponse>({
      path: `/crm/v4/objects/deals/${encodeURIComponent(dealId)}/associations/emails`,
    });
  }

  async getAssociatedTasks(
    objectType: string,
    objectId: string,
  ): Promise<HubSpotRequestResult<HubSpotAssociationsResponse>> {
    return this.request<HubSpotAssociationsResponse>({
      path: `/crm/v4/objects/${encodeURIComponent(objectType)}/${encodeURIComponent(objectId)}/associations/tasks`,
    });
  }

  async getContact(
    contactId: string,
    properties: string[] = ['phone'],
  ): Promise<HubSpotRequestResult<HubSpotContactResponse>> {
    return this.request<HubSpotContactResponse>({
      path: `/crm/objects/2026-03/contacts/${encodeURIComponent(contactId)}`,
      params: {
        properties: properties.join(','),
      },
    });
  }

  async searchContacts(
    input: HubSpotContactSearchRequest,
  ): Promise<HubSpotRequestResult<HubSpotContactSearchResponse>> {
    return this.request<HubSpotContactSearchResponse>({
      path: '/crm/objects/2026-03/contacts/search/',
      method: 'POST',
      data: {
        filterGroups: input.filterGroups,
        properties: input.properties || ['phone', 'hubspot_owner_id'],
        sorts: input.sorts || [],
        limit: input.limit || 10,
      },
    });
  }

  async getOwnerById(ownerId: string): Promise<HubSpotRequestResult<HubSpotOwnerResponse>> {
    return this.request<HubSpotOwnerResponse>({
      path: `/crm/owners/2026-03/${encodeURIComponent(ownerId)}`,
      params: {
        idProperty: 'id',
      },
    });
  }

  async searchUsersByEmail(email: string): Promise<HubSpotRequestResult<HubSpotUserSearchResponse>> {
    return this.request<HubSpotUserSearchResponse>({
      path: '/crm/objects/2026-03/users/search/',
      method: 'POST',
      data: {
        filterGroups: [
          {
            filters: [
              {
                propertyName: 'hs_email',
                operator: 'EQ',
                value: email,
              },
            ],
          },
        ],
        properties: ['hubspot_owner_id'],
        limit: 10,
      },
    });
  }

  async updateContact(contactId: string, properties: Record<string, string>): Promise<HubSpotRequestResult<HubSpotContactResponse>> {
    return this.request<HubSpotContactResponse>({
      path: `/crm/objects/2026-03/contacts/${encodeURIComponent(contactId)}`,
      method: 'PATCH',
      data: {
        properties,
      },
    });
  }

  async searchContactsByProperty(
    propertyName: string,
    value: string,
    properties: string[] = ['email', 'firstname', 'lastname', 'phone'],
  ): Promise<HubSpotRequestResult<HubSpotContactSearchResponse>> {
    return this.request<HubSpotContactSearchResponse>({
      path: '/crm/objects/2026-03/contacts/search',
      method: 'POST',
      data: {
        properties,
        filterGroups: [
          {
            filters: [
              {
                propertyName,
                operator: 'EQ',
                value,
              },
            ],
          },
        ],
        limit: 1,
      },
    });
  }

  async createContact(input: HubSpotCreateContactInput): Promise<HubSpotRequestResult<HubSpotContactResponse>> {
    const data: {
      properties: Record<string, string>;
      associations?: typeof input.associations;
    } = {
      properties: input.properties,
    };

    if (input.associations?.length) {
      data.associations = input.associations;
    }

    return this.request<HubSpotContactResponse>({
      path: '/crm/objects/2026-03/contacts',
      method: 'POST',
      data,
    });
  }

  async searchContactsByOwner(
    ownerId: string,
    options: { limit?: number; after?: string } = {},
  ): Promise<HubSpotRequestResult<HubSpotContactSearchResponse>> {
    return this.request<HubSpotContactSearchResponse>({
      path: '/crm/objects/2026-03/contacts/search',
      method: 'POST',
      data: {
        properties: ['phone'],
        filterGroups: [
          {
            filters: [
              {
                propertyName: 'hubspot_owner_id',
                operator: 'EQ',
                value: ownerId,
              },
            ],
          },
        ],
        limit: options.limit ?? 100,
        ...(options.after ? { after: options.after } : {}),
      },
    });
  }

  async searchContactsByPhone(
    phone: string,
    additionalPhones: string[] = [],
  ): Promise<HubSpotRequestResult<HubSpotContactSearchResponse>> {
    const phoneValues = [...new Set([phone, ...additionalPhones].map((value) => value.trim()).filter(Boolean))];
    return this.request<HubSpotContactSearchResponse>({
      path: '/crm/objects/2026-03/contacts/search/',
      method: 'POST',
      data: {
        filterGroups: phoneValues.map((value) => ({
          filters: [
            {
              propertyName: 'phone',
              operator: 'EQ',
              value,
            },
          ],
        })),
        properties: ['firstname', 'lastname', 'phone', 'email', 'createdate'],
        sorts: [
          {
            propertyName: 'createdate',
            direction: 'ASCENDING',
          },
        ],
        limit: 100,
      },
    });
  }

  async searchDealsByAssociatedContact(
    contactId: string,
    options: { limit?: number; after?: string; properties?: string[] } = {},
  ): Promise<HubSpotRequestResult<HubSpotDealSearchResponse>> {
    return this.request<HubSpotDealSearchResponse>({
      path: '/crm/objects/2026-03/deals/search',
      method: 'POST',
      data: {
        filterGroups: [
          {
            filters: [
              {
                propertyName: 'associations.contact',
                operator: 'EQ',
                value: contactId,
              },
            ],
          },
        ],
        properties: options.properties ?? ['unread_sms_unresolved'],
        limit: options.limit ?? 100,
        ...(options.after ? { after: options.after } : {}),
      },
    });
  }

  async getTeams(): Promise<HubSpotRequestResult<HubSpotTeamsResponse>> {
    return this.request<HubSpotTeamsResponse>({
      path: '/settings/users/2026-03/teams',
    });
  }

  async getAssociatedNotes(
    objectType: string,
    objectId: string,
  ): Promise<HubSpotRequestResult<HubSpotAssociationsResponse>> {
    return this.request<HubSpotAssociationsResponse>({
      path: `/crm/v4/objects/${encodeURIComponent(objectType)}/${encodeURIComponent(objectId)}/associations/notes`,
    });
  }

  async getDeal(
    dealId: string,
    properties: string[] = ['hs_pinned_engagement_id', 'hs_object_id'],
  ): Promise<HubSpotRequestResult<HubSpotDealResponse>> {
    return this.request<HubSpotDealResponse>({
      path: `/crm/v3/objects/deals/${encodeURIComponent(dealId)}`,
      params: {
        properties: properties.join(','),
      },
    });
  }

  async createDeal(input: HubSpotCreateDealInput): Promise<HubSpotRequestResult<HubSpotDealResponse>> {
    const data: {
      properties: Record<string, string>;
      associations?: typeof input.associations;
    } = {
      properties: input.properties,
    };

    if (input.associations?.length) {
      data.associations = input.associations;
    }

    return this.request<HubSpotDealResponse>({
      path: '/crm/objects/2026-03/deals',
      method: 'POST',
      data,
    });
  }

  async getDealWithContacts(
    dealId: string,
    properties: string[] = ['hs_object_id'],
  ): Promise<HubSpotRequestResult<HubSpotDealResponse>> {
    return this.request<HubSpotDealResponse>({
      path: `/crm/objects/2026-03/deal/${encodeURIComponent(dealId)}`,
      params: {
        properties: properties.join(','),
        associations: 'contacts',
      },
    });
  }

  async getConversationThreadsByContact(
    contactId: string,
    after?: string,
  ): Promise<HubSpotRequestResult<HubSpotConversationThreadsResponse>> {
    return this.request<HubSpotConversationThreadsResponse>({
      path: '/conversations/v3/conversations/threads',
      params: {
        associatedContactId: contactId,
        ...(after ? { after } : {}),
      },
    }, {
      timeoutMs: CONVERSATIONS_TIMEOUT_MS,
      retryCount: 1,
      retryDelayMs: CONVERSATIONS_RETRY_DELAY_MS,
      retryStatuses: CONVERSATIONS_RETRY_STATUSES,
    });
  }

  async getConversationThread(
    threadId: string,
  ): Promise<HubSpotRequestResult<HubSpotConversationThread>> {
    return this.request<HubSpotConversationThread>({
      path: `/conversations/v3/conversations/threads/${encodeURIComponent(threadId)}`,
    }, {
      timeoutMs: CONVERSATIONS_TIMEOUT_MS,
      retryCount: 1,
      retryDelayMs: CONVERSATIONS_RETRY_DELAY_MS,
      retryStatuses: CONVERSATIONS_RETRY_STATUSES,
    });
  }

  async getConversationThreadMessages(
    threadId: string,
    after?: string,
  ): Promise<HubSpotRequestResult<HubSpotConversationMessagesResponse>> {
    return this.request<HubSpotConversationMessagesResponse>({
      path: `/conversations/v3/conversations/threads/${encodeURIComponent(threadId)}/messages/`,
      params: after ? { after } : undefined,
    }, {
      timeoutMs: CONVERSATIONS_TIMEOUT_MS,
      retryCount: 1,
      retryDelayMs: CONVERSATIONS_RETRY_DELAY_MS,
      retryStatuses: CONVERSATIONS_RETRY_STATUSES,
    });
  }

  async getEmailContent(emailId: string): Promise<HubSpotRequestResult<HubSpotEmailResponse>> {
    return this.request<HubSpotEmailResponse>({
      path: `/crm/v3/objects/emails/${encodeURIComponent(emailId)}`,
      params: {
        properties:
          'hs_email_subject,hs_email_text,hs_email_html,hs_email_from_email,hs_email_direction,hs_email_status,hs_createdate,hs_lastmodifieddate,hs_object_id',
      },
    });
  }

  async getDealPipelines(): Promise<HubSpotRequestResult<HubSpotPipelinesResponse>> {
    return this.request<HubSpotPipelinesResponse>({
      path: '/crm/v3/pipelines/deals',
    });
  }

  async getTask(taskId: string): Promise<HubSpotRequestResult<HubSpotTaskResponse>> {
    return this.request<HubSpotTaskResponse>({
      path: `/crm/v3/objects/tasks/${encodeURIComponent(taskId)}`,
      params: {
        properties:
          'hs_createdate,hs_lastmodifieddate,hs_queue_membership_ids,hs_task_body,hs_task_priority,hs_task_status,hs_task_subject,hs_task_type,hs_timestamp',
      },
    });
  }

  async getQueue(queueId: string): Promise<HubSpotRequestResult<HubSpotQueueResponse>> {
    return this.request<HubSpotQueueResponse>({
      path: `/engagements/v1/queues/${encodeURIComponent(queueId)}`,
    });
  }

  async createNote(input: HubSpotCreateNoteInput): Promise<HubSpotRequestResult<HubSpotNoteResponse>> {
    return this.request<HubSpotNoteResponse>({
      path: '/crm/v3/objects/notes',
      method: 'POST',
      data: {
        properties: {
          hs_note_body: input.body,
          hs_timestamp: input.timestamp || new Date().toISOString(),
        },
        associations: input.associations || [],
      },
    });
  }

  async createDealOwnerSyncActivity(
    input: HubSpotCreateDealOwnerSyncActivityInput,
  ): Promise<HubSpotRequestResult<HubSpotNoteResponse>> {
    return this.request<HubSpotNoteResponse>({
      path: '/crm/objects/2026-03/notes',
      method: 'POST',
      data: {
        properties: {
          hs_note_body: input.body,
          hs_timestamp: input.timestamp || new Date().toISOString(),
          hubspot_owner_id: input.ownerId,
        },
        associations: [
          {
            to: { id: input.contactId },
            types: [
              {
                associationCategory: 'HUBSPOT_DEFINED',
                associationTypeId: 202,
              },
            ],
          },
          {
            to: { id: input.dealId },
            types: [
              {
                associationCategory: 'HUBSPOT_DEFINED',
                associationTypeId: 214,
              },
            ],
          },
        ],
      },
    });
  }

  async getNote(noteId: string): Promise<HubSpotRequestResult<HubSpotNoteResponse>> {
    return this.request<HubSpotNoteResponse>({
      path: `/crm/v3/objects/notes/${encodeURIComponent(noteId)}`,
      params: {
        properties:
          'hs_note_body,hs_timestamp,hs_createdate,hs_lastmodifieddate,hs_object_id',
      },
    });
  }

  async updateNote(
    noteId: string,
    input: HubSpotUpdateNoteInput,
  ): Promise<HubSpotRequestResult<HubSpotNoteResponse>> {
    return this.request<HubSpotNoteResponse>({
      path: `/crm/v3/objects/notes/${encodeURIComponent(noteId)}`,
      method: 'PATCH',
      data: {
        properties: {
          ...(input.body !== undefined ? { hs_note_body: input.body } : {}),
          ...(input.timestamp !== undefined ? { hs_timestamp: input.timestamp } : {}),
        },
      },
    });
  }

  async deleteNote(noteId: string): Promise<HubSpotRequestResult<HubSpotObjectUpdateResponse>> {
    return this.request<HubSpotObjectUpdateResponse>({
      path: `/crm/v3/objects/notes/${encodeURIComponent(noteId)}`,
      method: 'DELETE',
    });
  }

  async pinNoteToObject(
    objectType: string,
    objectId: string,
    noteId: string,
  ): Promise<HubSpotRequestResult<HubSpotObjectUpdateResponse>> {
    return this.request<HubSpotObjectUpdateResponse>({
      path: `/crm/v3/objects/${encodeURIComponent(objectType)}/${encodeURIComponent(objectId)}`,
      method: 'PATCH',
      data: {
        properties: {
          hs_pinned_engagement_id: noteId,
        },
      },
    });
  }

  async associateObjectsDefault(
    fromObjectType: string,
    fromObjectId: string,
    toObjectType: string,
    toObjectId: string,
  ): Promise<HubSpotRequestResult<Record<string, never>>> {
    return this.request<Record<string, never>>({
      path: `/crm/v4/objects/${encodeURIComponent(fromObjectType)}/${encodeURIComponent(fromObjectId)}/associations/default/${encodeURIComponent(toObjectType)}/${encodeURIComponent(toObjectId)}`,
      method: 'PUT',
      data: {},
    });
  }

  async updateDeal(
    dealId: string,
    input: HubSpotUpdateDealInput,
  ): Promise<HubSpotRequestResult<HubSpotObjectUpdateResponse>> {
    return this.request<HubSpotObjectUpdateResponse>({
      path: `/crm/v3/objects/deals/${encodeURIComponent(dealId)}`,
      method: 'PATCH',
      data: {
        properties: input.properties,
      },
    }, this.defaultRetryBehavior());
  }

  async searchObjects<TProperties extends HubSpotGenericObjectProperties = HubSpotGenericObjectProperties>(
    objectType: string,
    input: HubSpotObjectSearchRequest,
  ): Promise<HubSpotRequestResult<HubSpotGenericSearchResponse<TProperties>>> {
    return this.request<HubSpotGenericSearchResponse<TProperties>>({
      path: `/crm/v3/objects/${encodeURIComponent(objectType)}/search`,
      method: 'POST',
      data: {
        ...(input.filterGroups ? { filterGroups: input.filterGroups } : {}),
        ...(input.properties ? { properties: input.properties } : {}),
        ...(input.sorts ? { sorts: input.sorts } : {}),
        ...(input.query ? { query: input.query } : {}),
        limit: input.limit ?? 100,
        ...(input.after ? { after: input.after } : {}),
      },
    }, this.defaultRetryBehavior());
  }

  async getObject<TProperties extends HubSpotGenericObjectProperties = HubSpotGenericObjectProperties>(
    objectType: string,
    objectId: string,
    properties: string[] = [],
  ): Promise<HubSpotRequestResult<HubSpotGenericObjectResponse<TProperties>>> {
    return this.request<HubSpotGenericObjectResponse<TProperties>>({
      path: `/crm/v3/objects/${encodeURIComponent(objectType)}/${encodeURIComponent(objectId)}`,
      params: properties.length > 0 ? { properties: properties.join(',') } : undefined,
    }, this.defaultRetryBehavior());
  }

  async createObject<TProperties extends HubSpotGenericObjectProperties = HubSpotGenericObjectProperties>(
    objectType: string,
    input: HubSpotCreateObjectInput,
  ): Promise<HubSpotRequestResult<HubSpotGenericObjectResponse<TProperties>>> {
    return this.request<HubSpotGenericObjectResponse<TProperties>>({
      path: `/crm/v3/objects/${encodeURIComponent(objectType)}`,
      method: 'POST',
      data: {
        properties: input.properties,
        ...(input.associations?.length ? { associations: input.associations } : {}),
      },
    }, this.defaultRetryBehavior());
  }

  async updateObject<TProperties extends HubSpotGenericObjectProperties = HubSpotGenericObjectProperties>(
    objectType: string,
    objectId: string,
    properties: HubSpotGenericObjectProperties,
  ): Promise<HubSpotRequestResult<HubSpotGenericObjectResponse<TProperties>>> {
    return this.request<HubSpotGenericObjectResponse<TProperties>>({
      path: `/crm/v3/objects/${encodeURIComponent(objectType)}/${encodeURIComponent(objectId)}`,
      method: 'PATCH',
      data: {
        properties,
      },
    }, this.defaultRetryBehavior());
  }

  async associateObjectsByTypeId(
    fromObjectType: string,
    fromObjectId: string,
    toObjectType: string,
    toObjectId: string,
    associationCategory: string,
    associationTypeId: number,
  ): Promise<HubSpotRequestResult<Record<string, unknown>>> {
    return this.request<Record<string, unknown>>({
      path: `/crm/v4/objects/${encodeURIComponent(fromObjectType)}/${encodeURIComponent(fromObjectId)}/associations/${encodeURIComponent(toObjectType)}/${encodeURIComponent(toObjectId)}`,
      method: 'PUT',
      data: [
        {
          associationCategory,
          associationTypeId,
        },
      ],
    }, this.defaultRetryBehavior());
  }

  async getObjectSchema(objectType: string): Promise<HubSpotRequestResult<HubSpotObjectSchema>> {
    return this.request<HubSpotObjectSchema>({
      path: `/crm-object-schemas/v3/schemas/${encodeURIComponent(objectType)}`,
    }, this.defaultRetryBehavior());
  }

  async getAssociationLabels(
    fromObjectType: string,
    toObjectType: string,
  ): Promise<HubSpotRequestResult<HubSpotAssociationLabelsResponse>> {
    return this.request<HubSpotAssociationLabelsResponse>({
      path: `/crm/v4/associations/${encodeURIComponent(fromObjectType)}/${encodeURIComponent(toObjectType)}/labels`,
    }, this.defaultRetryBehavior());
  }

  private async request<T>({
    path,
    method,
    params,
    data,
  }: HubSpotRequestOptions, behavior: HubSpotRequestBehavior = {}): Promise<HubSpotRequestResult<T>> {
    if (!this.isConfigured()) {
      return {
        ok: false,
        error: 'HUBSPOT_ACCESS_TOKEN is not configured',
      };
    }

    const retryStatuses = behavior.retryStatuses ?? [];
    const maxAttempts = Math.max(1, (behavior.retryCount ?? 0) + 1);
    let attempt = 0;
    let lastFailure: HubSpotRequestResult<T> | null = null;

    while (attempt < maxAttempts) {
      attempt += 1;

      const result = await this.requestOnce<T>({ path, method, params, data }, behavior);

      if (result.ok) {
        return result;
      }

      lastFailure = result;

      const shouldRetry =
        attempt < maxAttempts &&
        result.status !== undefined &&
        retryStatuses.includes(result.status);

      if (!shouldRetry) {
        return result;
      }

      this.logger.warn(
        {
          path,
          attempt,
          nextAttempt: attempt + 1,
          status: result.status,
          error: result.error,
        },
        'Retrying HubSpot request after retryable failure',
      );

      await this.delay(behavior.retryDelayMs ?? 0);
    }

    return lastFailure ?? {
      ok: false,
      error: 'HubSpot request failed',
    };
  }

  private async requestOnce<T>({
    path,
    method,
    params,
    data,
  }: HubSpotRequestOptions, behavior: HubSpotRequestBehavior): Promise<HubSpotRequestResult<T>> {
    const normalizedMethod = (method || 'GET').toUpperCase();

    try {
      const requestOptions: HubSpotSdkRequestOptions = {
        path,
        method: normalizedMethod,
        qs: params,
        defaultJson: true,
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
      };

      if (normalizedMethod !== 'GET' && normalizedMethod !== 'HEAD') {
        requestOptions.body = data ?? {};
      }

      const response = await this.withTimeout(
        this.api.apiRequest(requestOptions),
        behavior.timeoutMs,
        path,
      );
      const responseText = await response.text();
      const responseData = this.parseResponseBody<T>(responseText);

      if (!response.ok) {
        return {
          ok: false,
          error: this.extractErrorMessage(responseData, responseText),
          status: response.status,
        };
      }

      return {
        ok: true,
        data: responseData,
        status: response.status,
      };
    } catch (error) {
      return this.handleRequestError(error, path, normalizedMethod);
    }
  }

  private handleRequestError<T>(error: unknown, path: string, method: string): HubSpotRequestResult<T> {
    const rawMessage = error instanceof Error ? error.message : 'Unknown HubSpot error';
    const message = this.sanitizeErrorMessage(rawMessage);

    if (method !== 'GET' && method !== 'HEAD') {
      this.logger.error(
        {
          path,
          method,
          message,
        },
        'Unexpected HubSpot request failure',
      );
    }

    return {
      ok: false,
      error: message,
    };
  }

  private async withTimeout<T>(promise: Promise<T>, timeoutMs: number | undefined, path: string): Promise<T> {
    if (!timeoutMs || timeoutMs <= 0) {
      return promise;
    }

    let timeoutHandle: NodeJS.Timeout | null = null;

    try {
      return await Promise.race([
        promise,
        new Promise<T>((_, reject) => {
          timeoutHandle = setTimeout(() => {
            reject(new Error(`Request timed out after ${timeoutMs}ms for ${path}`));
          }, timeoutMs);
        }),
      ]);
    } finally {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
      }
    }
  }

  private async delay(ms: number): Promise<void> {
    if (ms <= 0) {
      return;
    }

    await new Promise<void>((resolve) => {
      setTimeout(resolve, ms);
    });
  }

  private parseResponseBody<T>(body: string): T {
    if (!body) {
      return {} as T;
    }

    try {
      return JSON.parse(body) as T;
    } catch {
      return body as T;
    }
  }

  private extractErrorMessage(responseData: unknown, fallbackText: string): string {
    if (typeof responseData === 'string' && responseData.trim()) {
      return responseData;
    }

    if (
      responseData &&
      typeof responseData === 'object' &&
      'message' in responseData &&
      typeof responseData.message === 'string'
    ) {
      return responseData.message;
    }

    return fallbackText || 'HubSpot request failed';
  }

  private sanitizeErrorMessage(message: string): string {
    const trimmed = message.trim();

    if (!trimmed) {
      return 'HubSpot request failed';
    }

    if (/^request to https?:\/\/\S+ failed, reason:/i.test(trimmed)) {
      return 'Connection error.';
    }

    return trimmed.replace(/https?:\/\/\S+/gi, '[redacted-url]');
  }

  private defaultRetryBehavior(): HubSpotRequestBehavior {
    return {
      retryCount: DEFAULT_RETRY_COUNT,
      retryDelayMs: DEFAULT_RETRY_DELAY_MS,
      retryStatuses: DEFAULT_RETRY_STATUSES,
    };
  }
}
