import { FastifyReply, FastifyRequest } from 'fastify';
import { DealSmsCardError } from '../../application/deal-sms-card.errors';
import type { SendDealSmsResponse } from '../../domain/deal-sms-card.types';
import { getErrorContext, dealSmsCardLogger } from '../../shared/deal-sms-card.logger';
import { ResolveDealSmsOptionsUseCase } from '../../application/use-cases/resolve-deal-sms-options.use-case';
import { SendDealSmsUseCase } from '../../application/use-cases/send-deal-sms.use-case';

type DealParams = {
    dealId: string;
};

type SendSmsBody = {
    lineId?: string;
    to?: string;
    text?: string;
};

export class DealSmsCardController {
    constructor(
        private readonly resolveDealSmsOptionsUseCase: ResolveDealSmsOptionsUseCase,
        private readonly sendDealSmsUseCase: SendDealSmsUseCase,
    ) {}

    async getSmsOptions(request: FastifyRequest, reply: FastifyReply) {
        const params = request.params as DealParams;

        try {
            const options = await this.resolveDealSmsOptionsUseCase.execute(params.dealId);
            return reply.status(200).send({ options });
        } catch (error) {
            return this.handleError(error, reply, 'Failed to load deal SMS options');
        }
    }

    async sendSms(request: FastifyRequest, reply: FastifyReply) {
        const params = request.params as DealParams;
        const body = (request.body || {}) as SendSmsBody;

        try {
            const result = await this.sendDealSmsUseCase.execute({
                dealId: params.dealId,
                lineId: body.lineId || '',
                to: body.to || '',
                text: body.text || '',
            });

            return reply.status(200).send(result satisfies SendDealSmsResponse);
        } catch (error) {
            return this.handleError(error, reply, 'Failed to send deal SMS');
        }
    }

    private handleError(error: unknown, reply: FastifyReply, message: string) {
        if (error instanceof DealSmsCardError) {
            dealSmsCardLogger.warn(
                {
                    ...getErrorContext(error),
                    statusCode: error.statusCode,
                },
                message,
            );

            return reply.status(error.statusCode).send({
                success: false,
                error: error.message,
            });
        }

        dealSmsCardLogger.error(getErrorContext(error), message);
        return reply.status(500).send({
            success: false,
            error: 'Internal server error',
        });
    }
}
