import { AircallAiCallMarkerService } from '@shared/infrastructure/locks/aircall-ai-call-marker.service';
import { QueueService } from '@shared/infrastructure/queue/queue';
import { aircallLogger } from '@config/logger';

type AircallAssignedUser = {
    id?: string | number | null;
    email?: string | null;
};

type AircallWebhookUser = {
    id?: string | number | null;
    email?: string | null;
};

type AircallWebhookPayload = {
    resource?: string;
    event?: string;
    data?: {
        id?: string | number;
        call_uuid?: string | null;
        raw_digits?: string | null;
        external_number?: string | null;
        direction?: string | null;
        status?: string | null;
        missed_call_reason?: string | null;
        call_end_reason?: string | null;
        assigned_to?: AircallAssignedUser | null;
        user?: AircallWebhookUser | null;
        agent?: AircallWebhookUser | null;
        teammate?: AircallWebhookUser | null;
        sender?: AircallWebhookUser | null;
    } | null;
};

type FirstResponseOwnerJobData = {
    event: string;
    sourceId: string | number | null;
    callUuid?: string | null;
    rawDigits: string;
    direction?: string | null;
    status?: string | null;
    missedCallReason?: string | null;
    ownerEmail?: string | null;
    ownerAircallUserId?: string | number | null;
};

export class AircallWebhookHandlers {
    private readonly firstResponseDelayMs = Number(process.env.AIRCALL_FIRST_RESPONSE_DELAY_MS ?? 30000);

    private isMissedInboundCall(payload: {
        event: string;
        direction: string | null;
        status: string | null;
        missedCallReason: string | null;
    }): boolean {
        return (
            payload.event === 'call.ended' &&
            payload.direction === 'inbound' &&
            payload.status === 'done' &&
            payload.missedCallReason !== null
        );
    }

    constructor(
        private readonly queueService: QueueService,
        private readonly aircallAiCallMarkerService: AircallAiCallMarkerService,
    ) {}

    private enqueueSyncJob(data: { callId: string | number | null; rawDigits: string }): void {
        void this.queueService.add('sync-owner-aircall-to-hubspot', data)
            .then(() => {
                aircallLogger.info({ callId: data.callId, rawDigits: data.rawDigits }, 'Aircall owner sync job added to queue');
            })
            .catch((error) => {
                aircallLogger.error(
                    {
                        callId: data.callId,
                        rawDigits: data.rawDigits,
                        errorMessage: error instanceof Error ? error.message : 'Unknown queue error',
                    },
                    'Failed to add Aircall owner sync job to queue',
                );
            });
    }

    private enqueueFirstResponseOwnerJob(data: FirstResponseOwnerJobData): void {
        const delay = (
            data.event === 'call.ended' &&
            !this.isMissedInboundCall({
                event: data.event,
                direction: data.direction?.trim() || null,
                status: data.status?.trim() || null,
                missedCallReason: data.missedCallReason?.trim() || null,
            })
        ) ? this.firstResponseDelayMs : 0;

        void this.queueService.add(
            'sync-owner-aircall-first-response',
            data,
            delay > 0 ? { delay } : undefined,
        )
            .then(() => {
                aircallLogger.info(
                    { event: data.event, sourceId: data.sourceId, rawDigits: data.rawDigits, delayMs: delay },
                    'Aircall first response owner sync job added to queue',
                );
            })
            .catch((error) => {
                aircallLogger.error(
                    {
                        event: data.event,
                        sourceId: data.sourceId,
                        rawDigits: data.rawDigits,
                        errorMessage: error instanceof Error ? error.message : 'Unknown queue error',
                    },
                    'Failed to add Aircall first response owner sync job to queue',
                );
            });
    }

    private getEventUser(data: AircallWebhookPayload['data']): AircallWebhookUser | null {
        return data?.user || data?.agent || data?.teammate || data?.sender || null;
    }

    async handle(payload: unknown): Promise<void> {
        const event = payload as AircallWebhookPayload;
        const resource = event.resource?.trim() || '';
        const eventName = event.event?.trim() || '';

        if (resource === 'call' && eventName === 'call.assigned') {
            const assignedTo = event.data?.assigned_to;
            if (!assignedTo) {
                aircallLogger.info({ callId: event.data?.id ?? null }, 'Call is unassigned, skipping');
                return;
            }

            const rawDigits = event.data?.raw_digits?.trim() || '';
            if (!rawDigits) {
                aircallLogger.info({ callId: event.data?.id ?? null }, 'Call raw_digits is empty, skipping');
                return;
            }

            this.enqueueSyncJob({
                callId: event.data?.id ?? null,
                rawDigits,
            });
            return;
        }

        if (resource === 'call' && eventName === 'call.ended') {
            const rawDigits = event.data?.raw_digits?.trim() || '';
            if (!rawDigits) {
                aircallLogger.info({ event: eventName, callId: event.data?.id ?? null }, 'Call raw_digits is empty, skipping');
                return;
            }

            const user = this.getEventUser(event.data);
            this.enqueueFirstResponseOwnerJob({
                event: eventName,
                sourceId: event.data?.id ?? null,
                callUuid: event.data?.call_uuid?.trim() || null,
                rawDigits,
                direction: event.data?.direction?.trim() || null,
                status: event.data?.status?.trim() || null,
                missedCallReason: event.data?.missed_call_reason?.trim() || null,
                ownerEmail: user?.email?.trim() || null,
                ownerAircallUserId: user?.id ?? null,
            });
            return;
        }

        if (resource === 'call' && eventName === 'call.voicemail_left') {
            const rawDigits = event.data?.raw_digits?.trim() || '';
            if (!rawDigits) {
                aircallLogger.info({ event: eventName, callId: event.data?.id ?? null }, 'Call raw_digits is empty, skipping');
                return;
            }

            this.enqueueFirstResponseOwnerJob({
                event: eventName,
                sourceId: event.data?.id ?? null,
                callUuid: event.data?.call_uuid?.trim() || null,
                rawDigits,
                direction: event.data?.direction?.trim() || null,
                status: event.data?.status?.trim() || null,
                missedCallReason: event.data?.missed_call_reason?.trim() || null,
            });
            return;
        }

        if (resource === 'ai_voice_agent' && eventName === 'ai_voice_agent.ended') {
            const callUuid = event.data?.call_uuid?.trim() || '';
            const callEndReason = event.data?.call_end_reason?.trim() || '';
            if (!callUuid) {
                aircallLogger.info({ event: eventName }, 'AI Voice Agent ended webhook does not contain call_uuid, skipping marker');
                return;
            }

            if (callEndReason !== 'escalated') {
                void this.aircallAiCallMarkerService.markAiAnswered(callUuid)
                    .then(() => {
                        aircallLogger.info({ event: eventName, callUuid, callEndReason }, 'Marked call as AI-answered');
                    })
                    .catch((error) => {
                        aircallLogger.error(
                            {
                                event: eventName,
                                callUuid,
                                callEndReason,
                                errorMessage: error instanceof Error ? error.message : 'Unknown Redis error',
                            },
                            'Failed to mark call as AI-answered',
                        );
                    });
            }

            return;
        }

        if (resource === 'message' && eventName === 'message.sent') {
            const externalNumber = event.data?.external_number?.trim() || event.data?.raw_digits?.trim() || '';
            if (!externalNumber) {
                aircallLogger.info({ event: eventName, messageId: event.data?.id ?? null }, 'Message external_number is empty, skipping');
                return;
            }

            const user = this.getEventUser(event.data);
            this.enqueueFirstResponseOwnerJob({
                event: eventName,
                sourceId: event.data?.id ?? null,
                rawDigits: externalNumber,
                ownerEmail: user?.email?.trim() || null,
                ownerAircallUserId: user?.id ?? null,
            });
            return;
        }

        aircallLogger.info({ resource, event: eventName }, 'Ignoring unsupported Aircall webhook');
    }
}
