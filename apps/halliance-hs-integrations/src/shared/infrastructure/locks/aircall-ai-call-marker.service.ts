import type IORedis from 'ioredis';

export class AircallAiCallMarkerService {
    private readonly ttlSeconds = Number(process.env.AIRCALL_AI_CALL_MARKER_TTL_SECONDS ?? 1800);

    constructor(private readonly redis: IORedis) {}

    async markAiAnswered(callUuid: string): Promise<void> {
        if (!callUuid) {
            return;
        }

        await this.redis.set(this.buildKey(callUuid), '1', 'EX', this.ttlSeconds);
    }

    async isAiAnswered(callUuid: string): Promise<boolean> {
        if (!callUuid) {
            return false;
        }

        const result = await this.redis.exists(this.buildKey(callUuid));
        return result === 1;
    }

    private buildKey(callUuid: string): string {
        return `aircall:ai-answered:${callUuid}`;
    }
}
