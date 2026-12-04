import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../prisma";

const DEFAULT_RETENTION_DAYS = 180;

/**
 * Trims the fastest-growing table. `UsageRecord` keeps one row per inference
 * request; without pruning the database grows without bound. Only settled rows
 * older than the retention window are removed, in bounded batches so a large
 * backlog never locks the table for a long transaction. Billing balances live
 * in `TokenLedger`, which is never touched here.
 */
@Injectable()
export class RetentionService {
  private readonly logger = new Logger(RetentionService.name);

  constructor(private readonly prisma: PrismaService) {}

  async pruneUsageRecords(): Promise<{ deleted: number }> {
    const days = Number(process.env.USAGE_RETENTION_DAYS ?? DEFAULT_RETENTION_DAYS);
    if (!Number.isFinite(days) || days <= 0) {
      this.logger.log("Usage retention disabled (USAGE_RETENTION_DAYS <= 0)");
      return { deleted: 0 };
    }

    const cutoff = new Date(Date.now() - days * 24 * 3600 * 1000);
    const batchSize = 5_000;
    let deleted = 0;

    for (;;) {
      const batch = await this.prisma.usageRecord.findMany({
        where: { status: "SETTLED", createdAt: { lt: cutoff } },
        select: { id: true },
        take: batchSize,
      });
      if (batch.length === 0) break;
      const result = await this.prisma.usageRecord.deleteMany({
        where: { id: { in: batch.map((r) => r.id) } },
      });
      deleted += result.count;
      if (batch.length < batchSize) break;
    }

    this.logger.log(`Pruned ${deleted} usage records older than ${days} days`);
    return { deleted };
  }
}
