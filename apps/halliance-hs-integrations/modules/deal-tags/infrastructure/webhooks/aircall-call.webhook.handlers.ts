import { aircallLogger } from '@config/logger';
import { WebhookDedupeLockService } from '@shared/infrastructure/locks/webhook-dedupe-lock.service';
import { QueueService } from '@shared/infrastructure/queue/queue';

type AircallCallWebhookPayload = {
    resource?: string | null;
    event?: string | null;
    data?: {
        id?: number | null;
        direction?: string | null;
        status?: string | null;
        missed_call_reason?: string | null;
        raw_digits?: string | null;
    } | null;
};

export class AircallCallWebhookHandlers {
    constructor(
        private readonly queueService: QueueService,
        private readonly webhookDedupeLockService: WebhookDedupeLockService,
    ) {}

    private async enqueueCallSyncJob(data: { event: string; callId: number | null; direction: string;
        status: string; missedCallReason: string | null; rawDigits: string }): Promise<void> {
        try {
            await this.queueService.add('sync-deal-tags-aircall-call', data);
            aircallLogger.info(
                { event: data.event, callId: data.callId, rawDigits: data.rawDigits },
                'Aircall Call deal tags sync job added to queue',
            );
        } catch (error) {
            if (data.callId != null) {
                await this.webhookDedupeLockService.releaseInFlight('aircall', 'call', data.event, String(data.callId));
            }

            aircallLogger.error(
                {
                    event: data.event,
                    callId: data.callId,
                    rawDigits: data.rawDigits,
                    errorMessage: error instanceof Error ? error.message : 'Unknown queue error',
                },
                'Failed to add Aircall Call deal tags sync job to queue',
            );
        }
    }

    async handle(payload: unknown): Promise<void> {
        const event = payload as AircallCallWebhookPayload;
        const resource = event.resource?.trim() || '';
        const eventName = event.event?.trim() || '';

        if (resource !== 'call' || (eventName !== 'call.ended')) {
            aircallLogger.info({ resource, event: eventName }, 'Ignoring unsupported Aircall Call webhook');
            return;
        }

        const callId = event.data?.id ?? null;
        const direction = event.data?.direction?.trim() || '';
        const status = event.data?.status?.trim() || '';
        const missedCallReason = event.data?.missed_call_reason?.trim() || null;
        const rawDigits = event.data?.raw_digits?.trim() || '';

        if (!direction || !status || !rawDigits) {
            aircallLogger.info({ event: eventName, callId }, 'Aircall Call data is incomplete, skipping');
            return;
        }

        if (callId != null) {
            if (await this.webhookDedupeLockService.isProcessed('aircall', 'call', eventName, String(callId))) {
                aircallLogger.info({ event: eventName, callId }, 'Skipping already processed Aircall Call webhook');
                return;
            }

            const acquired = await this.webhookDedupeLockService.acquireInFlight('aircall', 'call', eventName, String(callId));
            if (!acquired) {
                aircallLogger.info({ event: eventName, callId }, 'Skipping duplicate Aircall Call webhook');
                return;
            }
        }

        await this.enqueueCallSyncJob({
            event: eventName,
            callId,
            direction,
            status,
            missedCallReason,
            rawDigits,
        });
    }
}
