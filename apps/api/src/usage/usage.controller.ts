import { Controller, Get, Param, Query, Res } from "@nestjs/common";
import type { FastifyReply } from "fastify";
import { CustomerRole, StaffPermission, TokenTier, type AuthUser } from "@pijarai/types";
import { PrismaService } from "../prisma";
import { CurrentUser, RequirePermission, Roles } from "../auth/auth.guard";

@Controller("me/usage")
export class UsageController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query("model") model?: string,
    @Query("tier") tier?: string,
    @Query("apiKeyId") apiKeyId?: string,
    @Query("from") from?: string,
    @Query("to") to?: string,
    @Query("page") page = "1",
    @Query("pageSize") pageSize = "20",
  ) {
    const take = Math.min(Number(pageSize) || 20, 100);
    const skip = (Math.max(Number(page) || 1, 1) - 1) * take;
    const where = {
      customerId: user.id,
      ...(model ? { model } : {}),
      ...(tier ? { tier: tier as TokenTier } : {}),
      ...(apiKeyId ? { apiKeyId } : {}),
      ...(from || to
        ? {
            createdAt: {
              ...(from ? { gte: new Date(from) } : {}),
              ...(to ? { lte: new Date(to) } : {}),
            },
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.usageRecord.findMany({ where, take, skip, orderBy: { createdAt: "desc" } }),
      this.prisma.usageRecord.count({ where }),
    ]);
    return {
      items: items.map((r) => ({
        id: r.id,
        model: r.model,
        tier: r.tier,
        promptTokens: r.promptTokens,
        completionTokens: r.completionTokens,
        cachedTokens: r.cachedTokens,
        billedTokens: Number(r.billedTokens),
        estimated: r.estimated,
        streamed: r.streamed,
        status: r.status,
        latencyMs: r.latencyMs,
        createdAt: r.createdAt.toISOString(),
      })),
      total,
      page: Number(page),
      pageSize: take,
    };
  }

  @Get("overview")
  async overview(@CurrentUser() user: AuthUser) {
    const [totals, byModel, byTier] = await Promise.all([
      this.prisma.usageRecord.aggregate({
        where: { customerId: user.id, status: "SETTLED" },
        _sum: { billedTokens: true, promptTokens: true, completionTokens: true, cachedTokens: true },
        _count: true,
      }),
      this.prisma.usageRecord.groupBy({
        by: ["model"],
        where: { customerId: user.id, status: "SETTLED" },
        _sum: { billedTokens: true },
        _count: true,
      }),
      this.prisma.usageRecord.groupBy({
        by: ["tier"],
        where: { customerId: user.id, status: "SETTLED" },
        _sum: { billedTokens: true },
        _count: true,
      }),
    ]);
    return {
      totals: {
        requests: totals._count,
        billedTokens: Number(totals._sum.billedTokens ?? 0n),
        promptTokens: totals._sum.promptTokens ?? 0,
        completionTokens: totals._sum.completionTokens ?? 0,
        cachedTokens: totals._sum.cachedTokens ?? 0,
      },
      byModel: byModel.map((m) => ({
        model: m.model,
        requests: m._count,
        billedTokens: Number(m._sum.billedTokens ?? 0n),
      })),
      byTier: byTier.map((t) => ({
        tier: t.tier,
        requests: t._count,
        billedTokens: Number(t._sum.billedTokens ?? 0n),
      })),
    };
  }

  /** Daily series for charts: billed tokens + requests per day for N days. */
  @Get("daily")
  async daily(@CurrentUser() user: AuthUser, @Query("days") days = "30") {
    const span = Math.min(Math.max(Number(days) || 30, 1), 90);
    const since = new Date();
    since.setUTCHours(0, 0, 0, 0);
    since.setUTCDate(since.getUTCDate() - (span - 1));

    const rows = await this.prisma.usageRecord.findMany({
      where: { customerId: user.id, status: "SETTLED", createdAt: { gte: since } },
      select: { createdAt: true, billedTokens: true, tier: true },
    });
    const byDay = new Map<string, { billedTokens: number; requests: number; regular: number; premium: number }>();
    for (let i = 0; i < span; i += 1) {
      const d = new Date(since);
      d.setUTCDate(since.getUTCDate() + i);
      byDay.set(d.toISOString().slice(0, 10), { billedTokens: 0, requests: 0, regular: 0, premium: 0 });
    }
    for (const r of rows) {
      const key = r.createdAt.toISOString().slice(0, 10);
      const bucket = byDay.get(key);
      if (!bucket) continue;
      const billed = Number(r.billedTokens);
      bucket.billedTokens += billed;
      bucket.requests += 1;
      if (r.tier === "PREMIUM") bucket.premium += billed;
      else bucket.regular += billed;
    }
    return [...byDay.entries()].map(([date, v]) => ({ date, ...v }));
  }

  /** Export the customer's settled usage as CSV. */
  @Get("export.csv")
  async exportCsv(@CurrentUser() user: AuthUser, @Res() reply: FastifyReply) {
    const rows = await this.prisma.usageRecord.findMany({
      where: { customerId: user.id, status: "SETTLED" },
      orderBy: { createdAt: "desc" },
      take: 50_000,
    });
    const header = "createdAt,model,tier,promptTokens,completionTokens,cachedTokens,billedTokens,estimated,streamed,latencyMs\n";
    const body = rows
      .map((r) =>
        [
          r.createdAt.toISOString(),
          r.model,
          r.tier,
          r.promptTokens,
          r.completionTokens,
          r.cachedTokens,
          Number(r.billedTokens),
          r.estimated,
          r.streamed,
          r.latencyMs,
        ].join(","),
      )
      .join("\n");
    reply
      .header("content-type", "text/csv; charset=utf-8")
      .header("content-disposition", 'attachment; filename="pijarai-usage.csv"')
      .send(header + body);
  }
}

@Controller("admin/customers")
@Roles(CustomerRole.ADMIN)
@RequirePermission(StaffPermission.CUSTOMERS_MANAGE)
export class AdminUsageController {
  constructor(private readonly prisma: PrismaService) {}

  @Get(":id/usage")
  async usage(
    @Param("id") customerId: string,
    @Query("page") page = "1",
    @Query("pageSize") pageSize = "50",
  ) {
    const take = Math.min(Number(pageSize) || 50, 200);
    const skip = (Math.max(Number(page) || 1, 1) - 1) * take;
    const items = await this.prisma.usageRecord.findMany({
      where: { customerId },
      take,
      skip,
      orderBy: { createdAt: "desc" },
    });
    return {
      items: items.map((r) => ({
        id: r.id,
        customerId: r.customerId,
        model: r.model,
        tier: r.tier,
        billedTokens: Number(r.billedTokens),
        estimated: r.estimated,
        status: r.status,
        createdAt: r.createdAt.toISOString(),
      })),
      page: Number(page),
      pageSize: take,
    };
  }
}
