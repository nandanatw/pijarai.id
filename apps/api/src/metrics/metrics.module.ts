import { Global, Module } from "@nestjs/common";
import { MetricsService } from "./metrics.service";
import { MetricsController } from "./metrics.controller";
import { DiskService } from "../common/disk.service";

@Global()
@Module({
  controllers: [MetricsController],
  providers: [MetricsService, DiskService],
  exports: [MetricsService, DiskService],
})
export class MetricsModule {}
