import { Controller, Get, Query } from "@nestjs/common";
import { CustomerRole, CustomerStatus, StaffPermission, TokenTier } from "@pijarai/types";
// Admin accounts are excluded from the customer list by default (role=CUSTOMER).
import { PrismaService } from "../prisma";
import { DiskService } from "../common/disk.service";
import { RequirePermission, Roles } from "../auth/auth.guard";

@Controller("admin")
@Roles(CustomerRole.ADMIN)
export class AdminOverviewController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly disk: DiskService,
  ) {}

  @Get("overview")
  @RequirePermission(StaffPermission.FINANCE_READ)
  async overview() {
    const [customers, activeCustomers, depositsPaid, models] = await Promise.all([
      this.prisma.customer.count(),
      this.prisma.customer.count({ where: { status: CustomerStatus.ACTIVE } }),
      this.prisma.deposit.aggregate({
        where: { status: "PAID" },
        _sum: { priceIdr: true },
        _count: true,
      }),
      this.prisma.model.count({ where: { enabled: true } }),
    ]);
    // Bound the window so the dashboard does not aggregate the full history on
    // every request.
    const usageSince = new Date(Date.now() - 30 * 24 * 3600 * 1000);
    const usage = await this.prisma.usageRecord.aggregate({
      where: { status: "SETTLED", createdAt: { gte: usageSince } },
      _sum: { billedTokens: true, promptTokens: true, completionTokens: true },
      _count: true,
    });
    // Upstream reference cost per 1,000,000 tokens (WeizeRouter public rates).
    const REFERENCE_IDR_PER_MILLION: Record<string, number> = { REGULAR: 25, PREMIUM: 29 };
    const tokensByTier = await this.prisma.usageRecord.groupBy({
      by: ["tier"],
      where: { status: "SETTLED", createdAt: { gte: usageSince } },
      _sum: { promptTokens: true, completionTokens: true },
    });
    let upstreamCostIdr = 0;
    const tierTokens = tokensByTier.map((g) => {
      const tokens = (g._sum.promptTokens ?? 0) + (g._sum.completionTokens ?? 0);
      const rate = REFERENCE_IDR_PER_MILLION[g.tier] ?? 0;
      const cost = (tokens / 1_000_000) * rate;
      upstreamCostIdr += cost;
      return { tier: g.tier, tokens, referenceRateIdrPerMillion: rate, upstreamCostIdr: Math.round(cost) };
    });
    const grossRevenueIdr = depositsPaid._sum.priceIdr ?? 0;

    const diskUsage = await this.disk.usage();
    return {
      customers: { total: customers, active: activeCustomers },
      revenue: {
        paidDeposits: depositsPaid._count,
        grossIdr: grossRevenueIdr,
      },
      models: { enabled: models },
      usage: {
        requests: usage._count,
        billedTokens: Number(usage._sum.billedTokens ?? 0n),
        promptTokens: usage._sum.promptTokens ?? 0,
        completionTokens: usage._sum.completionTokens ?? 0,
      },
      // Upstream cost (estimated from reference rates) and gross margin.
      economics: {
        windowDays: 30,
        tierTokens,
        upstreamCostIdr: Math.round(upstreamCostIdr),
        grossRevenueIdr,
        grossMarginIdr: Math.round(grossRevenueIdr - upstreamCostIdr),
        note: "Upstream cost diperkirakan dari tarif acuan Rp25/Rp29 per 1JT token; verifikasi dengan panel WeizeRouter.",
      },
      disk: diskUsage
        ? {
            path: diskUsage.path,
            totalBytes: diskUsage.totalBytes,
            usedBytes: diskUsage.usedBytes,
            usedRatio: diskUsage.usedRatio,
          }
        : null,
    };
  }

  @Get("customers")
  @RequirePermission(StaffPermission.CUSTOMERS_MANAGE)
  async customers(
    @Query("q") q?: string,
    @Query("status") status?: string,
    @Query("role") role?: string,
    @Query("page") page = "1",
    @Query("pageSize") pageSize = "20",
  ) {
    const take = Math.min(Number(pageSize) || 20, 100);
    const skip = (Math.max(Number(page) || 1, 1) - 1) * take;
    const where = {
      // Default to customers only; pass ?role=ALL to include admins.
      ...(role === "ALL" ? {} : { role: (role as CustomerRole) ?? CustomerRole.CUSTOMER }),
      ...(q ? { OR: [{ email: { contains: q, mode: "insensitive" as const } }, { name: { contains: q, mode: "insensitive" as const } }] } : {}),
      ...(status ? { status: status as CustomerStatus } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.customer.findMany({
        where,
        take,
        skip,
        orderBy: { createdAt: "desc" },
        include: { vaults: true },
      }),
      this.prisma.customer.count({ where }),
    ]);
    return {
      items: items.map((c) => ({
        id: c.id,
        email: c.email,
        name: c.name,
        role: c.role,
        status: c.status,
        createdAt: c.createdAt.toISOString(),
        // Only the canonical combined vault is exposed for spending/display; the
// legacy PREMIUM row is history, not a second balance.
        balances: c.vaults
          .filter((v) => v.tier === TokenTier.REGULAR)
          .map((v) => ({ tier: v.tier, balanceTokens: Number(v.balanceTokens) })),
      })),
      total,
      page: Number(page),
      pageSize: take,
    };
  }
}
