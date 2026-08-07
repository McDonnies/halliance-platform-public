import { AircallClient } from '@halliance/api-clients';
import { normalizePhoneForAircallSearch } from '@shared/utils/phone-normalization';
import { DealSmsCardError } from '../deal-sms-card.errors';
import type { SendDealSmsInput, SendDealSmsResponse } from '../../domain/deal-sms-card.types';
import { dealSmsCardLogger } from '../../shared/deal-sms-card.logger';
import { ResolveDealSmsOptionsUseCase } from './resolve-deal-sms-options.use-case';

const SMS_LINE_IDS_BY_INPUT = new Map([
    ['1000001', '1000001'],
    ['business one', '1000001'],
    ['1000002', '1000002'],
    ['business two', '1000002'],
]);

function resolveSmsLineId(input: string): string | null {
    return SMS_LINE_IDS_BY_INPUT.get(input.trim().toLowerCase()) ?? null;
}

export class SendDealSmsUseCase {
    constructor(
        private readonly aircallClient: AircallClient,
        private readonly resolveDealSmsOptionsUseCase: ResolveDealSmsOptionsUseCase,
    ) {}

    async execute(input: SendDealSmsInput): Promise<SendDealSmsResponse> {
        const dealId = input.dealId.trim();
        const requestedLineId = input.lineId.trim();
        const rawPhone = input.to.trim();
        const text = input.text.trim();

        if (!dealId) {
            throw new DealSmsCardError('dealId is required', 400);
        }

        if (!rawPhone) {
            throw new DealSmsCardError('to is required', 400);
        }

        if (!text) {
            throw new DealSmsCardError('text is required', 400);
        }

        if (!requestedLineId) {
            throw new DealSmsCardError('lineId is required', 400);
        }

        const lineId = resolveSmsLineId(requestedLineId);
        if (!lineId) {
            throw new DealSmsCardError('Selected SMS line is not allowed', 400);
        }

        const normalizedPhone = normalizePhoneForAircallSearch(rawPhone);
        if (!normalizedPhone) {
            throw new DealSmsCardError('Selected phone is invalid', 400);
        }

        const options = await this.resolveDealSmsOptionsUseCase.execute(dealId);
        const selectedOption = options.find((option) => option.value === normalizedPhone.display);
        if (!selectedOption) {
            throw new DealSmsCardError('Selected phone is not available for this deal', 400);
        }

        const sendResult = await this.aircallClient.sendSmsInAgentConversation(lineId, {
            to: selectedOption.value,
            body: text,
        });

        if (!sendResult.ok) {
            throw new DealSmsCardError(sendResult.error, sendResult.status || 502);
        }

        const messageId = sendResult.data.id;
        const status = sendResult.data.status?.trim() || null;

        dealSmsCardLogger.info(
            {
                dealId,
                to: selectedOption.value,
                contactId: selectedOption.contactId,
                lineId,
                messageId: messageId ? String(messageId) : null,
                status,
            },
            'Sent deal SMS through Aircall',
        );

        return {
            success: true,
            to: selectedOption.value,
            lineId,
            messageId: messageId ? String(messageId) : null,
            status,
        };
    }
}
