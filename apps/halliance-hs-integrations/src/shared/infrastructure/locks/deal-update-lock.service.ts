import type IORedis from 'ioredis';

export class DealUpdateLockService {
    private readonly ttlMs = Number(process.env.DEAL_UPDATE_LOCK_TTL_MS ?? 15000);
    private readonly acquireTimeoutMs = Number(process.env.DEAL_UPDATE_LOCK_ACQUIRE_TIMEOUT_MS ?? 10000);
    private readonly retryDelayMs = Number(process.env.DEAL_UPDATE_LOCK_RETRY_DELAY_MS ?? 100);

    constructor(private readonly redis: IORedis) {}

    async withLock<T>(dealId: string, operation: () => Promise<T>): Promise<T> {
        const key = this.buildKey(dealId);
        const token = `${Date.now()}:${Math.random()}`;
        const startedAt = Date.now();

        while (true) {
            const acquired = await this.redis.set(key, token, 'PX', this.ttlMs, 'NX');
            if (acquired === 'OK') {
                try {
                    return await operation();
                } finally {
                    const currentToken = await this.redis.get(key);
                    if (currentToken === token) {
                        await this.redis.del(key);
                    }
                }
            }

            if (Date.now() - startedAt >= this.acquireTimeoutMs) {
                throw new Error(`Timed out acquiring deal update lock for ${dealId}`);
            }

            await this.sleep(this.retryDelayMs);
        }
    }

    private buildKey(dealId: string): string {
        return `deal-update-lock:${dealId}`;
    }

    private async sleep(ms: number): Promise<void> {
        await new Promise((resolve) => setTimeout(resolve, ms));
    }
}
