import { FastifyReply, FastifyRequest } from 'fastify';
import { getErrorContext, logger } from '@config/logger';

export abstract class BaseWebhookController {
    async handle(request: FastifyRequest, reply: FastifyReply) {
        try {
            await this.process(request.body, request);
            return reply.status(200).send({ success: true });
        } catch (error) {
            this.getLogger().error(getErrorContext(error), 'Failed to process webhook');
            return reply.status(500).send({
                success: false,
                message: 'Webhook processing failed',
            });
        }
    }

    protected getLogger() {
        return logger;
    }

    protected abstract process(payload: any, request?: FastifyRequest): Promise<void>;
}
