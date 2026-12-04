import { Global, Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { MockUpstream, type UpstreamProvider } from "@pijarai/upstream";
import { NineRouterClient } from "@pijarai/nine-router";
import { UPSTREAM_PROVIDER } from "./upstream.tokens";

export { UPSTREAM_PROVIDER };

interface NineRouterSettings {
  baseUrl?: string;
  cliToken?: string;
  adminPassword?: string;
}

/**
 * Provides the active `UpstreamProvider` based on `UPSTREAM_DRIVER`.
 * Billing and the gateway depend only on this token, never on a concrete class.
 */
@Global()
@Module({
  providers: [
    {
      provide: UPSTREAM_PROVIDER,
      inject: [ConfigService],
      useFactory: (config: ConfigService): UpstreamProvider => {
        const driver = config.get<string>("upstreamDriver") ?? process.env.UPSTREAM_DRIVER ?? "mock";
        if (driver === "ninrouter") {
          const nr = config.get<NineRouterSettings>("nineRouter") ?? {};
          return new NineRouterClient({
            baseUrl: nr.baseUrl ?? process.env.NINEROUTER_BASE_URL ?? "http://localhost:20128",
            cliToken: nr.cliToken ?? (process.env.NINEROUTER_CLI_TOKEN || undefined),
            adminPassword: nr.adminPassword ?? (process.env.NINEROUTER_ADMIN_PASSWORD || undefined),
          });
        }
        return new MockUpstream();
      },
    },
  ],
  exports: [UPSTREAM_PROVIDER],
})
export class UpstreamModule {}
