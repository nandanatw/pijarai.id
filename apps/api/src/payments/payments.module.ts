import { Module } from "@nestjs/common";
import { BillingModule } from "../billing/billing.module";
import { DepositsService } from "./deposits.service";
import { TripayProvider } from "./tripay.provider";
import { PAYMENT_PROVIDER } from "./payment-provider.port";
import { WalletPackagesController, PaymentWebhookController } from "./payments.controller";
import { InvoicesController, AdminInvoicesController } from "./invoices.controller";

@Module({
  imports: [BillingModule],
  controllers: [
    WalletPackagesController,
    PaymentWebhookController,
    InvoicesController,
    AdminInvoicesController,
  ],
  providers: [
    DepositsService,
    { provide: PAYMENT_PROVIDER, useClass: TripayProvider },
  ],
  exports: [DepositsService],
})
export class PaymentsModule {}
