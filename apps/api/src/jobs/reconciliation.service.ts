import { Inject, Injectable, Logger } from "@nestjs/common";
import { TokenTier } from "@pijarai/types";
import { PrismaService } from "../prisma";
import { UPSTREAM_PROVIDER } from "../upstream/upstream.module";
import type { UpstreamProvider } from "@pijarai/upstream";
import { aggregateByApiKey } from "@pijarai/nine-router";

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
      const upstreamByKey = aggregateByApiKey(snapshot);

      const customers = await this.prisma.customer.findMany({
        where: { nineRouterKey: { isNot: null } },
        include: { nineRouterKey: true },
      });

      // Index upstream rows by mirror key id once. 9Router keys are
      // `sk-{machineId}-{keyId}-{crc8}`, so the raw apiKey segment contains the
      // 9Router keyId; map it back to the aggregate once, not per customer.
      const upstreamByMirrorId = new Map<
        string,
        { promptTokens: number; completionTokens: number }
      >();
      for (const customer of customers) {
        const mirrorKeyId = customer.nineRouterKey?.nrKeyId;
        if (!mirrorKeyId) continue;
        for (const [apiKey, stats] of upstreamByKey.entries()) {
          if (apiKey.includes(mirrorKeyId)) {
            upstreamByMirrorId.set(mirrorKeyId, stats);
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
        const upstreamUsage = mirrorKeyId ? upstreamByMirrorId.get(mirrorKeyId) : undefined;

        for (const tier of [TokenTier.REGULAR, TokenTier.PREMIUM]) {
          const pijaraiTokens = localByCustomerTier.get(`${customer.id}:${tier}`) ?? 0;
          const upstreamTokens = upstreamUsage
            ? upstreamUsage.promptTokens + upstreamUsage.completionTokens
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
                note: upstreamUsage ? "matched by mirror key id" : "no upstream rows found",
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
