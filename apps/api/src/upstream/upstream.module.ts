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
            usageBufferTokens: Number(process.env.NINEROUTER_USAGE_BUFFER_TOKENS ?? 0),
            baseUrl: nr.baseUrl ?? process.env.NINEROUTER_BASE_URL ?? "http://localhost:20128",
            cliToken: nr.cliToken ?? (process.env.NINEROUTER_CLI_TOKEN || undefined),
            adminPassword: nr.adminPassword ?? (process.env.NINEROUTER_ADMIN_PASSWORD || undefined),
            // Retry transient upstream failures (busy/429/5xx) with backoff.
            maxRetries: Number(process.env.UPSTREAM_MAX_RETRIES ?? 3),
            retryBaseDelayMs: Number(process.env.UPSTREAM_RETRY_BASE_DELAY_MS ?? 500),
            resolveAdminPassword: async () => {
              const saved = await prisma.providerConfig.findFirst({
                where: { kind: ProviderConfigKind.NINEROUTER_ADMIN, tier: null },
                orderBy: { updatedAt: "desc" },
              });
              return saved?.valueCiphertext ? crypto.decrypt(saved.valueCiphertext) : undefined;
            },
            // The real model catalog (ids + product_tier) comes from WeizeRouter,
            // not 9Router's provider view. Read the stored master key per call so
            // a rotated key is picked up without a restart. The connection
            // prefixes come from the registered provider configs.
            catalog: async () => {
              const saved = await prisma.providerConfig.findFirst({
                where: { kind: ProviderConfigKind.WEIZEROUTER_MASTER, tier: "REGULAR" },
                orderBy: { updatedAt: "desc" },
              });
              const apiKey = saved?.valueCiphertext
                ? crypto.decrypt(saved.valueCiphertext)
                : process.env.WEIZEROUTER_REGULAR_MASTER_KEY;
              if (!apiKey) return undefined;
              const registered = await prisma.providerConfig.findMany({
                where: { kind: ProviderConfigKind.WEIZEROUTER_MASTER },
              });
              const prefixFor = (tier: "REGULAR" | "PREMIUM") =>
                registered.find((c) => c.tier === tier)?.status.match(/^registered:[^:]+:[^:]+$/)
                  ? `weizerouter-${tier.toLowerCase()}`
                  : undefined;
              return {
                baseUrl: saved?.baseUrl ?? process.env.WEIZEROUTER_BASE_URL ?? "https://weizerouter.web.id",
                apiKey,
                regularPrefix: prefixFor("REGULAR"),
                premiumPrefix: prefixFor("PREMIUM"),
              };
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
