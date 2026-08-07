import type IORedis from 'ioredis';

export type AircallFirstResponseClaim = {
    ownerEmail?: string | null;
    ownerAircallUserId?: string | number | null;
    sourceId?: string | number | null;
};

type ClaimOwnershipResult = 'owned' | 'claimed-by-other';

type StoredClaim = {
    ownerEmail: string;
    ownerAircallUserId: string;
    sourceId: string;
};

export class AircallFirstResponseStateService {
    private readonly ttlSeconds = Number(process.env.AIRCALL_FIRST_RESPONSE_STATE_TTL_SECONDS ?? 900);

    constructor(private readonly redis: IORedis) {}

    async markPending(contactId: string): Promise<void> {
        if (!contactId) {
            return;
        }

        await this.redis.set(this.buildPendingKey(contactId), '1', 'EX', this.ttlSeconds);
    }

    async hasPending(contactId: string): Promise<boolean> {
        if (!contactId) {
            return false;
        }

        const result = await this.redis.exists(this.buildPendingKey(contactId));
        return result === 1;
    }

    async claim(contactId: string, claim: AircallFirstResponseClaim): Promise<ClaimOwnershipResult> {
        if (!contactId) {
            return 'claimed-by-other';
        }

        const normalizedClaim = this.normalizeClaim(claim);
        const claimKey = this.buildClaimKey(contactId);

        const existing = await this.getClaim(contactId);
        if (existing) {
            return this.isSameClaim(existing, normalizedClaim) ? 'owned' : 'claimed-by-other';
        }

        const result = await this.redis.set(
            claimKey,
            JSON.stringify(normalizedClaim),
            'EX',
            this.ttlSeconds,
            'NX',
        );

        if (result === 'OK') {
            return 'owned';
        }

        const current = await this.getClaim(contactId);
        return current && this.isSameClaim(current, normalizedClaim) ? 'owned' : 'claimed-by-other';
    }

    async clear(contactId: string): Promise<void> {
        if (!contactId) {
            return;
        }

        await this.redis.del(this.buildPendingKey(contactId), this.buildClaimKey(contactId));
    }

    private async getClaim(contactId: string): Promise<StoredClaim | null> {
        const raw = await this.redis.get(this.buildClaimKey(contactId));
        if (!raw) {
            return null;
        }

        try {
            const parsed = JSON.parse(raw) as Partial<StoredClaim>;
            return {
                ownerEmail: parsed.ownerEmail?.trim() || '',
                ownerAircallUserId: parsed.ownerAircallUserId?.trim() || '',
                sourceId: parsed.sourceId?.trim() || '',
            };
        } catch {
            return null;
        }
    }

    private normalizeClaim(claim: AircallFirstResponseClaim): StoredClaim {
        return {
            ownerEmail: claim.ownerEmail?.trim().toLowerCase() || '',
            ownerAircallUserId: claim.ownerAircallUserId == null ? '' : String(claim.ownerAircallUserId).trim(),
            sourceId: claim.sourceId == null ? '' : String(claim.sourceId).trim(),
        };
    }

    private isSameClaim(left: StoredClaim, right: StoredClaim): boolean {
        if (left.sourceId && right.sourceId) {
            return left.sourceId === right.sourceId;
        }

        if (left.ownerAircallUserId && right.ownerAircallUserId) {
            return left.ownerAircallUserId === right.ownerAircallUserId;
        }

        if (left.ownerEmail && right.ownerEmail) {
            return left.ownerEmail === right.ownerEmail;
        }

        return false;
    }

    private buildPendingKey(contactId: string): string {
        return `aircall:first-response:pending:contact:${contactId}`;
    }

    private buildClaimKey(contactId: string): string {
        return `aircall:first-response:claim:contact:${contactId}`;
    }
}
