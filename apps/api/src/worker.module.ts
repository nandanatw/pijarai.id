import { Module } from "@nestjs/common";
import { AppModule } from "./app.module";
import { JobsModule } from "./jobs/jobs.module";
import { SchedulerModule } from "./jobs/scheduler.module";

/**
 * Worker entry module. Adds the scheduled jobs (producer cron) and the BullMQ
 * processor (consumer) on top of the shared module graph. `SchedulerModule` is
 * registered ONLY here — the api container imports AppModule alone, which does
 * not include it — so recurring jobs are enqueued by exactly one container.
 */
@Module({
  imports: [AppModule, JobsModule, SchedulerModule],
})
export class WorkerModule {}
