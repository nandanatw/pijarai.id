import { Body, Controller, Get, NotFoundException, Param, Post, Query } from "@nestjs/common";
import { IsIn, IsInt, IsString, Min } from "class-validator";
import { TokenTier, CustomerRole, type AuthUser } from "@pijarai/types";
import { PrismaService } from "../prisma";
import { BillingService } from "../billing/billing.service";
import { AuditService } from "./audit.service";
import { CurrentUser, Roles } from "../auth/auth.guard";

class AdjustDto {
  @IsIn([TokenTier.REGULAR, TokenTier.PREMIUM])
  tier!: TokenTier;

  @IsInt()
  @Min(1)
  tokens!: number;

  @IsIn(["CREDIT", "DEBIT"])
  direction!: "CREDIT" | "DEBIT";

  @IsString()
  reason!: string;
}

@Controller("admin/finance")
@Roles(CustomerRole.ADMIN)
export class AdminFinanceController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly billing: BillingService,
    private readonly audit: AuditService,
  ) {}

  @Post("customers/:id/adjust")
  async adjust(
    @CurrentUser() admin: AuthUser,
    @Param("id") customerId: string,
    @Body() dto: AdjustDto,
  ) {
    const vault = await this.prisma.tokenVault.findUnique({
      where: { customerId_tier: { customerId, tier: dto.tier } },
    });
    if (!vault) throw new NotFoundException("Vault not found");
    const signed = dto.direction === "CREDIT" ? dto.tokens : -dto.tokens;

    const result = await this.billing.credit({
      customerId,
      vaultId: vault.id,
      tier: dto.tier,
      tokens: signed,
      type: "ADJUSTMENT",
      idempotencyKey: `adjust:${customerId}:${Date.now()}:${Math.random().toString(36).slice(2)}`,
      actorType: "ADMIN",
      adminId: admin.id,
      reason: dto.reason,
    });

    await this.audit.record({
      actorType: "ADMIN",
      actorId: admin.id,
      action: "FINANCE_ADJUST",
      entity: "TokenVault",
      entityId: vault.id,
      after: { tier: dto.tier, tokens: signed, balanceAfter: result.balanceAfter.toString() },
    });
    return { ok: true, balanceAfter: Number(result.balanceAfter) };
  }

  /** Paginated, filterable view of the append-only token ledger. */
  @Get("ledger")
  async ledger(
    @Query("tier") tier?: string,
    @Query("customerId") customerId?: string,
    @Query("type") type?: string,
    @Query("page") page = "1",
    @Query("pageSize") pageSize = "50",
  ) {
    const take = Math.min(Number(pageSize) || 50, 200);
    const skip = (Math.max(Number(page) || 1, 1) - 1) * take;
    const where = {
      ...(tier ? { tier: tier as TokenTier } : {}),
      ...(customerId ? { customerId } : {}),
      ...(type ? { type: type as never } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.tokenLedger.findMany({
        where,
        take,
        skip,
        orderBy: { createdAt: "desc" },
        include: { customer: { select: { email: true } } },
      }),
      this.prisma.tokenLedger.count({ where }),
    ]);
    return {
      items: items.map((e) => ({
        id: e.id,
        customerId: e.customerId,
        customerEmail: e.customer.email,
        tier: e.tier,
        type: e.type,
        tokens: Number(e.tokens),
        balanceAfter: Number(e.balanceAfter),
        refType: e.refType,
        refId: e.refId,
        actorType: e.actorType,
        reason: e.reason,
        createdAt: e.createdAt.toISOString(),
      })),
      total,
      page: Number(page),
      pageSize: take,
    };
  }

  /** All deposits across customers, with revenue summary. */
  @Get("deposits")
  async deposits(
    @Query("status") status?: string,
    @Query("page") page = "1",
    @Query("pageSize") pageSize = "50",
  ) {
    const take = Math.min(Number(pageSize) || 50, 200);
    const skip = (Math.max(Number(page) || 1, 1) - 1) * take;
    const where = status ? { status: status as never } : {};
    const [items, total, paid] = await Promise.all([
      this.prisma.deposit.findMany({
        where,
        take,
        skip,
        orderBy: { createdAt: "desc" },
        include: { customer: { select: { email: true } }, package: true },
      }),
      this.prisma.deposit.count({ where }),
      this.prisma.deposit.aggregate({
        where: { status: "PAID" },
        _sum: { priceIdr: true },
        _count: true,
      }),
    ]);
    return {
      items: items.map((d) => ({
        id: d.id,
        customerId: d.customerId,
        customerEmail: d.customer.email,
        label: d.package?.label ?? `${d.tier} top-up`,
        tier: d.tier,
        priceIdr: d.priceIdr,
        tokens: Number(d.tokens),
        status: d.status,
        provider: d.provider,
        providerRef: d.providerRef,
        createdAt: d.createdAt.toISOString(),
        paidAt: d.paidAt?.toISOString() ?? null,
      })),
      total,
      page: Number(page),
      pageSize: take,
      summary: { paidCount: paid._count, paidIdr: paid._sum.priceIdr ?? 0 },
    };
  }
}
