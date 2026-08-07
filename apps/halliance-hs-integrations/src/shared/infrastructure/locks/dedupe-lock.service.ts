import type IORedis from 'ioredis';

type OwnerSyncDirection = 'hubspot-to-aircall' | 'aircall-to-hubspot' | 'hubspot-contact-self-update';

export class DedupeLockService {
    private readonly ttlMs = Number(process.env.OWNER_SYNC_DEDUPE_TTL_MS ?? 120000);

    constructor(private readonly redis: IORedis) {}

    async isLocked(direction: OwnerSyncDirection, contactId: string, ownerId: string): Promise<boolean> {
        const result = await this.redis.exists(this.buildKey(direction, contactId, ownerId));
        return result === 1;
    }

    async lock(direction: OwnerSyncDirection, contactId: string, ownerId: string): Promise<void> {
        await this.redis.set(this.buildKey(direction, contactId, ownerId), '1', 'PX', this.ttlMs);
    }

    private buildKey(direction: OwnerSyncDirection, contactId: string, ownerId: string): string {
        return `owner-sync:${direction}:contact:${contactId}:owner:${ownerId}`;
    }
}
