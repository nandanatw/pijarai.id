import { Global, Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { MockUpstream, type UpstreamProvider } from "@pijarai/upstream";
import { NineRouterClient } from "@pijarai/nine-router";
import { UPSTREAM_PROVIDER } from "./upstream.tokens";
import { PrismaModule, PrismaService } from "../prisma";
import { CommonModule } from "../common/common.module";
import { CryptoService } from "../common/crypto.service";
import { ProviderConfigKind } from "@pijarai/types";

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
  imports: [PrismaModule, CommonModule],
  providers: [
    {
      provide: UPSTREAM_PROVIDER,
      inject: [ConfigService, PrismaService, CryptoService],
      useFactory: (config: ConfigService, prisma: PrismaService, crypto: CryptoService): UpstreamProvider => {
        const driver = config.get<string>("upstreamDriver") ?? process.env.UPSTREAM_DRIVER ?? "mock";
        if (driver === "ninrouter") {
          const nr = config.get<NineRouterSettings>("nineRouter") ?? {};
          return new NineRouterClient({
            baseUrl: nr.baseUrl ?? process.env.NINEROUTER_BASE_URL ?? "http://localhost:20128",
            cliToken: nr.cliToken ?? (process.env.NINEROUTER_CLI_TOKEN || undefined),
            adminPassword: nr.adminPassword ?? (process.env.NINEROUTER_ADMIN_PASSWORD || undefined),
            resolveAdminPassword: async () => {
              const saved = await prisma.providerConfig.findFirst({
                where: { kind: ProviderConfigKind.NINEROUTER_ADMIN, tier: null },
                orderBy: { updatedAt: "desc" },
              });
              return saved?.valueCiphertext ? crypto.decrypt(saved.valueCiphertext) : undefined;
            },
          });
        }
        return new MockUpstream();
      },
    },
  ],
  exports: [UPSTREAM_PROVIDER],
})
export class UpstreamModule {}
