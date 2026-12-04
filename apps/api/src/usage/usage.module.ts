import { Module } from "@nestjs/common";
import { UsageController, AdminUsageController } from "./usage.controller";
import { CustomerModelsController } from "./customer-models.controller";

@Module({
  controllers: [UsageController, AdminUsageController, CustomerModelsController],
})
export class UsageModule {}
