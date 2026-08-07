import type IORedis from 'ioredis';

export class WebhookDedupeLockService {
    private readonly inFlightTtlMs = Number(process.env.WEBHOOK_IN_FLIGHT_TTL_MS ?? 300000);
    private readonly processedTtlMs = Number(process.env.WEBHOOK_DEDUPE_TTL_MS ?? 300000);

    constructor(private readonly redis: IORedis) {}

    async isProcessed(source: string, resource: string, eventName: string, resourceId: string): Promise<boolean> {
        const result = await this.redis.exists(this.buildProcessedKey(source, resource, eventName, resourceId));
        return result === 1;
    }

    async acquireInFlight(source: string, resource: string, eventName: string, resourceId: string): Promise<boolean> {
        const result = await this.redis.set(
            this.buildInFlightKey(source, resource, eventName, resourceId),
            '1',
            'PX',
            this.inFlightTtlMs,
            'NX',
        );

        return result === 'OK';
    }

    async markProcessed(source: string, resource: string, eventName: string, resourceId: string): Promise<void> {
        await this.redis.set(
            this.buildProcessedKey(source, resource, eventName, resourceId),
            '1',
            'PX',
            this.processedTtlMs,
        );
    }

    async releaseInFlight(source: string, resource: string, eventName: string, resourceId: string): Promise<void> {
        await this.redis.del(this.buildInFlightKey(source, resource, eventName, resourceId));
    }

    private buildInFlightKey(source: string, resource: string, eventName: string, resourceId: string): string {
        return `webhook-dedupe:in-flight:${source}:${resource}:${eventName}:${resourceId}`;
    }

    private buildProcessedKey(source: string, resource: string, eventName: string, resourceId: string): string {
        return `webhook-dedupe:processed:${source}:${resource}:${eventName}:${resourceId}`;
    }
}
