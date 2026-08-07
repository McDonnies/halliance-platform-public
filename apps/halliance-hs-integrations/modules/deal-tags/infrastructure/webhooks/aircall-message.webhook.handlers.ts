import { aircallLogger } from '@config/logger';
import { WebhookDedupeLockService } from '@shared/infrastructure/locks/webhook-dedupe-lock.service';
import { QueueService } from '@shared/infrastructure/queue/queue';

type AircallMessageWebhookPayload = {
    resource?: string | null;
    event?: string | null;
    data?: {
        id?: string | null;
        external_number?: string | null;
    } | null;
};

export class AircallMessageWebhookHandlers {
    constructor(
        private readonly queueService: QueueService,
        private readonly webhookDedupeLockService: WebhookDedupeLockService,
    ) {}

    private async enqueueSmsSyncJob(data: { event: string; messageId: string; externalNumber: string }): Promise<void> {
        try {
            await this.queueService.add('sync-deal-tags-aircall-message', data);
            aircallLogger.info(
                { event: data.event, messageId: data.messageId, externalNumber: data.externalNumber },
                'Aircall SMS deal tags sync job added to queue',
            );
        } catch (error) {
            if (data.messageId) {
                await this.webhookDedupeLockService.releaseInFlight('aircall', 'message', data.event, data.messageId);
            }

            aircallLogger.error(
                {
                    event: data.event,
                    messageId: data.messageId,
                    externalNumber: data.externalNumber,
                    errorMessage: error instanceof Error ? error.message : 'Unknown queue error',
                },
                'Failed to add Aircall SMS deal tags sync job to queue',
            );
        }
    }

    async handle(payload: unknown): Promise<void> {
        const event = payload as AircallMessageWebhookPayload;
        const resource = event.resource?.trim() || '';
        const eventName = event.event?.trim() || '';

        if (resource !== 'message' || (eventName !== 'message.received' && eventName !== 'message.sent')) {
            aircallLogger.info({ resource, event: eventName }, 'Ignoring unsupported Aircall message webhook');
            return;
        }

        const messageId = event.data?.id?.trim() || '';
        const externalNumber = event.data?.external_number?.trim() || '';

        if (!externalNumber) {
            aircallLogger.info({ event: eventName, messageId }, 'Aircall message external_number is empty, skipping');
            return;
        }

        if (messageId) {
            if (await this.webhookDedupeLockService.isProcessed('aircall', 'message', eventName, messageId)) {
                aircallLogger.info({ event: eventName, messageId }, 'Skipping already processed Aircall message webhook');
                return;
            }

            const acquired = await this.webhookDedupeLockService.acquireInFlight('aircall', 'message', eventName, messageId);
            if (!acquired) {
                aircallLogger.info({ event: eventName, messageId }, 'Skipping duplicate Aircall message webhook');
                return;
            }
        }

        await this.enqueueSmsSyncJob({
            event: eventName,
            messageId,
            externalNumber,
        });
    }
}
