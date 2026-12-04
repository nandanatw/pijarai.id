import { Body, Controller, NotFoundException, Param, Post } from "@nestjs/common";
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
}
