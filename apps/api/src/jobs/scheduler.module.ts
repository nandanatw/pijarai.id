import { Module } from "@nestjs/common";
import { QueueModule } from "./queue.module";
import { JobSchedulerService } from "./job-scheduler.service";

/**
 * Producer side: enqueues recurring jobs. Imported by the HTTP app so cron
 * scheduling happens in exactly one container.
 */
@Module({
  imports: [QueueModule],
  providers: [JobSchedulerService],
  exports: [QueueModule],
})
export class SchedulerModule {}
