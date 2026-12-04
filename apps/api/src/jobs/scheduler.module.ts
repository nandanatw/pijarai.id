import { Module } from "@nestjs/common";
import { QueueModule } from "./queue.module";
import { JobSchedulerService } from "./job-scheduler.service";

/**
 * Producer side: enqueues recurring jobs. Imported ONLY by WorkerModule so cron
 * scheduling happens in exactly one container (the worker, not the api).
 */
@Module({
  imports: [QueueModule],
  providers: [JobSchedulerService],
  exports: [QueueModule],
})
export class SchedulerModule {}
