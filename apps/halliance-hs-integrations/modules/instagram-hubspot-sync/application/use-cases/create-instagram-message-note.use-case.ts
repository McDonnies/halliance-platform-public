import { HubSpotClient } from '@halliance/api-clients';
import type { NormalizedInstagramEvent } from './instagram-webhook-events';
import { buildNoteBody, noteToDealAssociationTypeId, type InstagramContactIdentity } from './instagram-hubspot.shared';

export class CreateInstagramMessageNoteUseCase {
  constructor(private readonly hubspotClient: HubSpotClient) {}

  async execute(
    event: NormalizedInstagramEvent,
    identity: InstagramContactIdentity,
    dealId: string,
  ): Promise<string> {
    const created = await this.hubspotClient.createNote({
      body: buildNoteBody(event, identity),
      timestamp: event.timestamp || new Date().toISOString(),
      associations: [
        {
          to: { id: dealId },
          types: [
            {
              associationCategory: 'HUBSPOT_DEFINED',
              associationTypeId: noteToDealAssociationTypeId,
            },
          ],
        },
      ],
    });

    if (!created.ok) {
      throw new Error(created.error);
    }

    return created.data.id;
  }
}
