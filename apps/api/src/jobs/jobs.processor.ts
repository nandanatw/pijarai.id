import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Worker, type Job } from "bullmq";
import { JOBS_QUEUE, JobName } from "./queue.constants";
import { parseRedisConnection } from "./queue.module";
import { ReconciliationService } from "./reconciliation.service";
import { HoldsService } from "./holds.service";
import { BackupService } from "./backup.service";
import { RetentionService } from "./retention.service";
import { StaffService } from "../auth/staff.service";

/**
 * BullMQ worker. Consumes the jobs enqueued by `JobSchedulerService` and
 * dispatches them to the domain services. Runs only in the worker container.
 */
@Injectable()
export class JobsProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(JobsProcessor.name);
  private worker?: Worker;

  constructor(
    private readonly config: ConfigService,
    private readonly reconciliation: ReconciliationService,
    private readonly holds: HoldsService,
    private readonly backup: BackupService,
    private readonly retention: RetentionService,
    private readonly staff: StaffService,
  ) {}

  onModuleInit(): void {
    const connection = parseRedisConnection(this.config.get<string>("redisUrl") ?? "redis://localhost:6379");
    this.worker = new Worker(
      JOBS_QUEUE,
      async (job: Job) => this.dispatch(job),
      { connection, concurrency: 2 },
    );
    this.worker.on("failed", (job, error) => {
      this.logger.error(`Job ${job?.name} failed: ${error.message}`);
    });
    this.logger.log("BullMQ worker started");
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
  }

  private async dispatch(job: Job): Promise<unknown> {
    switch (job.name) {
      case JobName.RECONCILE: {
        const data = (job.data ?? {}) as { periodStart?: string; periodEnd?: string };
        if (data.periodStart && data.periodEnd) {
          return this.reconciliation.run(new Date(data.periodStart), new Date(data.periodEnd));
        }
        return this.reconciliation.runDaily();
      }
      case JobName.EXPIRE_HOLDS:
        return this.holds.expireStaleHolds();
      case JobName.BACKUP:
        return this.backup.backup();
      case JobName.RETENTION:
        return this.retention.pruneUsageRecords();
      case JobName.STAFF_SESSION_CLEANUP:
        return this.staff.cleanupExpiredSessions();
      default:
        this.logger.warn(`Unknown job: ${job.name}`);
        return null;
    }
  }
}
