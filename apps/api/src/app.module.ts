import { Module } from "@nestjs/common";
import { ScheduleModule } from "@nestjs/schedule";
import { AppConfigModule } from "./config";
import { CommonModule } from "./common/common.module";
import { MailModule } from "./mail/mail.module";
import { MetricsModule } from "./metrics/metrics.module";
import { PrismaModule } from "./prisma";
import { HealthModule } from "./health/health.module";
import { UpstreamModule } from "./upstream/upstream.module";
import { AuthModule } from "./auth/auth.module";
import { CustomersModule } from "./customers/customers.module";
import { KeysModule } from "./keys/keys.module";
import { BillingModule } from "./billing/billing.module";
import { UsageModule } from "./usage/usage.module";
import { GatewayModule } from "./gateway/gateway.module";
import { PaymentsModule } from "./payments/payments.module";
import { SupportModule } from "./support/support.module";
import { AdminModule } from "./admin/admin.module";
import { SchedulerModule } from "./jobs/scheduler.module";

@Module({
  imports: [
    AppConfigModule,
    CommonModule,
    MailModule,
    MetricsModule,
    PrismaModule,
    ScheduleModule.forRoot(),
    HealthModule,
    UpstreamModule,
    AuthModule,
    CustomersModule,
    KeysModule,
    BillingModule,
    UsageModule,
    GatewayModule,
    PaymentsModule,
    SupportModule,
    AdminModule,
    SchedulerModule,
  ],
})
export class AppModule {}
