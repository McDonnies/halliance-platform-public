import { Queue, Worker, Job, type ConnectionOptions, type JobsOptions } from 'bullmq';
import IORedis from 'ioredis';

const connection = new IORedis({
    host: process.env.REDIS_HOST || 'localhost',
    port: Number(process.env.REDIS_PORT) || 6379,
    password: process.env.REDIS_PASSWORD || undefined,
    maxRetriesPerRequest: null,
});
const bullConnection = connection as unknown as ConnectionOptions;

export class QueueService {
    private queues: Map<string, Queue> = new Map();
    private readonly syncOwnerConcurrency = Number(process.env.SYNC_OWNER_CONCURRENCY ?? 1);
    private readonly syncOwnerLimiterMax = Number(process.env.SYNC_OWNER_LIMITER_MAX ?? 1);
    private readonly syncOwnerLimiterDuration = Number(process.env.SYNC_OWNER_LIMITER_DURATION_MS ?? 1000);

    getRedisConnection(): IORedis {
        return connection;
    }

    getQueue(name: string): Queue {
        if (!this.queues.has(name)) {
            const queue = new Queue(name, {
                connection: bullConnection,
                defaultJobOptions: {
                    attempts: 3,
                    backoff: {
                        type: 'exponential',
                        delay: 2000,
                    },
                    removeOnComplete: true,
                    removeOnFail: false,
                },
            });
            this.queues.set(name, queue);
        }

        return this.queues.get(name)!;
    }

    async add(name: string, data: any, options?: JobsOptions) {
        const queue = this.getQueue(name);
        return queue.add(name, data, options);
    }

    createWorker(
        name: string,
        processor: (job: Job) => Promise<void>
    ): Worker {
        const isSyncOwnerQueue = name.startsWith('sync-owner');

        return new Worker(name, processor, { 
            connection: bullConnection,
            concurrency: isSyncOwnerQueue ? this.syncOwnerConcurrency : 10,
            limiter: {
                max: isSyncOwnerQueue ? this.syncOwnerLimiterMax : 10,
                duration: isSyncOwnerQueue ? this.syncOwnerLimiterDuration : 1000
            }
        });
    }
}
