import { Module } from "@nestjs/common";
import { BillingModule } from "../billing/billing.module";
import { KeysModule } from "../keys/keys.module";
import { CustomersModule } from "../customers/customers.module";
import { AdminOverviewController } from "./admin-overview.controller";
import { AdminFinanceController } from "./admin-finance.controller";
import { AdminModelsController } from "./admin-models.controller";
import {
  AdminPackagesController,
  AdminProvidersController,
  AdminReconciliationController,
  AdminSupportController,
} from "./admin-extra.controller";
import { AdminCustomersController, AdminAuditController } from "./admin-customers.controller";
import { AdminBackupController } from "./admin-backup.controller";
import { AdminUpstreamQuotaController } from "./admin-upstream-quota.controller";
import { AuditService } from "./audit.service";
import { ProviderRegistrationService } from "./provider-registration.service";
import { ModelHealthService } from "./model-health.service";

@Module({
  imports: [BillingModule, KeysModule, CustomersModule],
  controllers: [
    AdminOverviewController,
    AdminFinanceController,
    AdminModelsController,
    AdminPackagesController,
    AdminProvidersController,
    AdminReconciliationController,
    AdminSupportController,
    AdminCustomersController,
    AdminAuditController,
    AdminBackupController,
    AdminUpstreamQuotaController,
  ],
  providers: [AuditService, ProviderRegistrationService, ModelHealthService],
  exports: [AuditService, ProviderRegistrationService, ModelHealthService],
})
export class AdminModule {}
