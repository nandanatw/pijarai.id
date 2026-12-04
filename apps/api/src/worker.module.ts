import { Module } from "@nestjs/common";
import { AppModule } from "./app.module";
import { JobsModule } from "./jobs/jobs.module";

/**
 * Worker entry module. Extends the HTTP module graph with the scheduled jobs so
 * the worker container runs reconciliation/hold-expiry/backup while the api
 * container (which imports only AppModule) does not.
 */
@Module({
  imports: [AppModule, JobsModule],
})
export class WorkerModule {}
