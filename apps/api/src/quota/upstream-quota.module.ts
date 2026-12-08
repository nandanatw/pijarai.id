import { Global, Module } from "@nestjs/common";
import { UpstreamQuotaService } from "./upstream-quota.service";

/**
 * Provides upstream quota tracking to both the gateway (enforcement on HTTP 402)
 * and the admin panel (manual balance entry). Global so neither module needs to
 * import the other.
 */
@Global()
@Module({
  providers: [UpstreamQuotaService],
  exports: [UpstreamQuotaService],
})
export class UpstreamQuotaModule {}
