import { Module } from "@nestjs/common";
import { BillingService } from "./billing.service";
import { WalletController, AdminWalletController } from "./wallet.controller";

@Module({
  controllers: [WalletController, AdminWalletController],
  providers: [BillingService],
  exports: [BillingService],
})
export class BillingModule {}
