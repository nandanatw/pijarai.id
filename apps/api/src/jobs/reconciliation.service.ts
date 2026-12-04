import { Inject, Injectable, Logger } from "@nestjs/common";
import { TokenTier } from "@pijarai/types";
import { PrismaService } from "../prisma";
import { UPSTREAM_PROVIDER } from "../upstream/upstream.module";
import type { UpstreamProvider } from "@pijarai/upstream";

/**
 * Daily reconciliation: compare PijarAI per-customer token debits against the
 * upstream `byApiKey` aggregate for the same window.
 *
 * NOTE: 9Router keys `byApiKey` by `apiKey|model|provider`; we aggregate by the
 * raw apiKey segment. The mirror-key value is matched, never the composite key.
 * The upstream `period` is a fixed enum, so the daily run uses `24h` to match the
 * local 24h window. When `UPSTREAM_DRIVER=mock` the numbers are synthetic and
 * only validate wiring.
 */
@Injectable()
export class ReconciliationService {
  private readonly logger = new Logger(ReconciliationService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(UPSTREAM_PROVIDER) private readonly upstream: UpstreamProvider,
  ) {}

  /** Entry point invoked by the BullMQ processor. */
  async runDaily(): Promise<{ diffs: number }> {
    const periodEnd = new Date();
    const periodStart = new Date(periodEnd.getTime() - 24 * 3600 * 1000);
    // `getUsageStats` accepts only fixed periods; "24h" matches the window above.
    return this.run(periodStart, periodEnd, "24h");
  }

  async run(
    periodStart: Date,
    periodEnd: Date,
    upstreamPeriod = "24h",
  ): Promise<{ diffs: number }> {
    const tolerance = Number(process.env.RECONCILIATION_TOLERANCE_TOKENS ?? 0);
    const run = await this.prisma.reconciliationRun.create({
      data: { periodStart, periodEnd, status: "RUNNING" },
    });

    try {
      // Fetch upstream for the SAME window as the local aggregation.
      const snapshot = await this.upstream.getUsageStats(upstreamPeriod);

      const customers = await this.prisma.customer.findMany({
        where: { nineRouterKey: { isNot: null } },
        include: { nineRouterKey: true },
      });

      // Upstream `byApiKey` is keyed by apiKey|model|provider. Tier is NOT part
      // of the upstream aggregate, so map each upstream model to its tier via the
      // local Model table before attributing usage to a tier. Without this the
      // same upstream total would be counted against both REGULAR and PREMIUM.
      const models = await this.prisma.model.findMany({
        select: { upstreamModelId: true, tier: true },
      });
      const tierByModel = new Map<string, TokenTier>(
        models.map((m): [string, TokenTier] => [m.upstreamModelId, m.tier as TokenTier]),
      );

      // apiKey -> tier -> { promptTokens, completionTokens }
      const upstreamByKeyTier = new Map<
        string,
        Map<TokenTier, { promptTokens: number; completionTokens: number }>
      >();
      for (const entry of snapshot.byApiKey) {
        const tier = tierByModel.get(entry.rawModel);
        if (!tier) continue;
        const byTier =
          upstreamByKeyTier.get(entry.apiKey) ??
          new Map<TokenTier, { promptTokens: number; completionTokens: number }>();
        const current = byTier.get(tier) ?? { promptTokens: 0, completionTokens: 0 };
        current.promptTokens += entry.promptTokens;
        current.completionTokens += entry.completionTokens;
        byTier.set(tier, current);
        upstreamByKeyTier.set(entry.apiKey, byTier);
      }

      // Index upstream rows by mirror key id once. 9Router keys are
      // `sk-{machineId}-{keyId}-{crc8}`, so the raw apiKey segment contains the
      // 9Router keyId; map it back to the aggregate once, not per customer.
      const upstreamByMirrorId = new Map<
        string,
        Map<TokenTier, { promptTokens: number; completionTokens: number }>
      >();
      for (const customer of customers) {
        const mirrorKeyId = customer.nineRouterKey?.nrKeyId;
        if (!mirrorKeyId) continue;
        for (const [apiKey, byTier] of upstreamByKeyTier.entries()) {
          if (apiKey.includes(mirrorKeyId)) {
            upstreamByMirrorId.set(mirrorKeyId, byTier);
            break;
          }
        }
      }

      // Single grouped aggregation for the whole window instead of per-customer.
      const localGroups = await this.prisma.usageRecord.groupBy({
        by: ["customerId", "tier"],
        where: { status: "SETTLED", createdAt: { gte: periodStart, lt: periodEnd } },
        _sum: { promptTokens: true, completionTokens: true },
      });
      const localByCustomerTier = new Map(
        localGroups.map((g) => [
          `${g.customerId}:${g.tier}`,
          (g._sum.promptTokens ?? 0) + (g._sum.completionTokens ?? 0),
        ]),
      );

      let diffs = 0;
      for (const customer of customers) {
        const mirrorKeyId = customer.nineRouterKey?.nrKeyId;
        const upstreamTiers = mirrorKeyId ? upstreamByMirrorId.get(mirrorKeyId) : undefined;

        for (const tier of [TokenTier.REGULAR, TokenTier.PREMIUM]) {
          const pijaraiTokens = localByCustomerTier.get(`${customer.id}:${tier}`) ?? 0;
          const tierUsage = upstreamTiers?.get(tier);
          const upstreamTokens = tierUsage
            ? tierUsage.promptTokens + tierUsage.completionTokens
            : 0;
          const delta = BigInt(pijaraiTokens - upstreamTokens);

          if (Math.abs(Number(delta)) > tolerance) {
            diffs += 1;
            await this.prisma.reconciliationDiff.create({
              data: {
                runId: run.id,
                customerId: customer.id,
                tier,
                pijaraiTokens: BigInt(pijaraiTokens),
                upstreamTokens: BigInt(upstreamTokens),
                delta,
                note: tierUsage ? "matched by mirror key id + model tier" : "no upstream rows for tier",
              },
            });
          }
        }
      }

      await this.prisma.reconciliationRun.update({
        where: { id: run.id },
        data: { status: "COMPLETED", finishedAt: new Date() },
      });
      this.logger.log(`Reconciliation complete: ${diffs} diff(s)`);
      return { diffs };
    } catch (error) {
      await this.prisma.reconciliationRun.update({
        where: { id: run.id },
        data: { status: "FAILED", finishedAt: new Date() },
      });
      this.logger.error(`Reconciliation failed: ${(error as Error).message}`);
      throw error;
    }
  }
}
