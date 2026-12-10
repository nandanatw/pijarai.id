import { Inject, Injectable, Logger } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import type { Queue } from "bullmq";
import { JobName } from "./queue.constants";
import { JOBS_QUEUE_TOKEN } from "./queue.module";

/**
 * Schedules recurring work onto the BullMQ queue. Cron only ENQUEUES; the actual
 * work runs in the worker's `Processor` so it is retried, deduplicated by job id,
 * and never duplicated across containers.
 */
@Injectable()
export class JobSchedulerService {
  private readonly logger = new Logger(JobSchedulerService.name);

  constructor(@Inject(JOBS_QUEUE_TOKEN) private readonly queue: Queue) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async scheduleReconcile(): Promise<void> {
    await this.enqueue(JobName.RECONCILE, {});
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async scheduleExpireHolds(): Promise<void> {
    await this.enqueue(JobName.EXPIRE_HOLDS, {});
  }

  @Cron(CronExpression.EVERY_DAY_AT_2AM)
  async scheduleBackup(): Promise<void> {
    await this.enqueue(JobName.BACKUP, {});
  }

  @Cron(CronExpression.EVERY_DAY_AT_4AM)
  async scheduleRetention(): Promise<void> {
    await this.enqueue(JobName.RETENTION, {});
  }

  @Cron(CronExpression.EVERY_DAY_AT_4AM)
  async scheduleStaffSessionCleanup(): Promise<void> {
    await this.enqueue(JobName.STAFF_SESSION_CLEANUP, {});
  }

  private async enqueue(name: JobName, data: object): Promise<void> {
    // Stable jobId per minute bucket prevents duplicate enqueues if two
    // scheduler instances briefly overlap.
    // BullMQ rejects ':' in custom job ids, so join with '-'.
    const bucket = Math.floor(Date.now() / 60_000);
    try {
      await this.queue.add(name, data, { jobId: `${name}-${bucket}` });
    } catch (error) {
      this.logger.error(`Failed to enqueue ${name}: ${(error as Error).message}`);
    }
  }
}
