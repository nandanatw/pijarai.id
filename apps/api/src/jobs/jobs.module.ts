import { Module } from "@nestjs/common";
import { QueueModule } from "./queue.module";
import { ReconciliationService } from "./reconciliation.service";
import { HoldsService } from "./holds.service";
import { BackupService } from "./backup.service";
import { RetentionService } from "./retention.service";
import { JobsProcessor } from "./jobs.processor";
import { AuthModule } from "../auth/auth.module";

/**
 * Consumer side: runs the BullMQ worker and the domain job services. Imported
 * ONLY by WorkerModule, never by the HTTP app.
 */
@Module({
  imports: [QueueModule, AuthModule],
  providers: [ReconciliationService, HoldsService, BackupService, RetentionService, JobsProcessor],
  exports: [ReconciliationService, BackupService],
})
export class JobsModule {}
