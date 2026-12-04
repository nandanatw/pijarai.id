import { Global, Inject, Injectable, Module, type OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Queue } from "bullmq";
import { JOBS_QUEUE } from "./queue.constants";

export const JOBS_QUEUE_TOKEN = "JOBS_QUEUE";

export function parseRedisConnection(url: string): {
  host: string;
  port: number;
  password?: string;
  username?: string;
  db?: number;
} {
  const parsed = new URL(url);
  return {
    host: parsed.hostname,
    port: Number(parsed.port || 6379),
    ...(parsed.password ? { password: decodeURIComponent(parsed.password) } : {}),
    ...(parsed.username ? { username: parsed.username } : {}),
    ...(parsed.pathname && parsed.pathname !== "/"
      ? { db: Number(parsed.pathname.slice(1)) || 0 }
      : {}),
  };
}

/** Closes the queue on shutdown so the Redis connection does not leak. */
@Injectable()
export class QueueLifecycle implements OnModuleDestroy {
  constructor(@Inject(JOBS_QUEUE_TOKEN) private readonly queue: Queue) {}

  async onModuleDestroy(): Promise<void> {
    await this.queue.close().catch(() => undefined);
  }
}

/**
 * BullMQ queue shared by producers (api/worker bootstrap) and the worker
 * processor. Connection is derived from REDIS_URL.
 */
@Global()
@Module({
  providers: [
    {
      provide: JOBS_QUEUE_TOKEN,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new Queue(JOBS_QUEUE, {
          connection: parseRedisConnection(config.get<string>("redisUrl") ?? "redis://localhost:6379"),
          defaultJobOptions: {
            removeOnComplete: 100,
            removeOnFail: 500,
            attempts: 3,
            backoff: { type: "exponential", delay: 30_000 },
          },
        }),
    },
    QueueLifecycle,
  ],
  exports: [JOBS_QUEUE_TOKEN],
})
export class QueueModule {}
