import "reflect-metadata";
import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { WorkerModule } from "./worker.module";

/**
 * Worker entrypoint: runs the module graph with scheduled jobs (reconciliation,
 * hold expiry, backups) but without the HTTP listener.
 */
async function bootstrap(): Promise<void> {
  const app = await NestFactory.createApplicationContext(WorkerModule, { bufferLogs: true });
  app.enableShutdownHooks();
  new Logger("Worker").log("PijarAI worker started (scheduled jobs active)");
}

void bootstrap();
