import { Module } from "@nestjs/common";
import { GatewayController } from "./gateway.controller";
import { GatewayService } from "./gateway.service";
import { BillingModule } from "../billing/billing.module";
import { KeysModule } from "../keys/keys.module";

@Module({
  imports: [BillingModule, KeysModule],
  controllers: [GatewayController],
  providers: [GatewayService],
  exports: [GatewayService],
})
export class GatewayModule {}
