import { Body, Controller, Get, Post, Param } from "@nestjs/common";
import { IsIn, IsInt, IsOptional, IsString, Min } from "class-validator";
import { CustomerRole, StaffPermission, TokenTier, type AuthUser } from "@pijarai/types";
import { CurrentUser, RequirePermission, Roles } from "../auth/auth.guard";
import { AuditService } from "./audit.service";
import { UpstreamQuotaService } from "../quota/upstream-quota.service";

class SetBalanceDto {
  @IsIn([TokenTier.REGULAR, TokenTier.PREMIUM])
  tier!: TokenTier;

  @IsInt()
  @Min(0)
  balanceTokens!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  thresholdTokens?: number;

  @IsOptional()
  @IsString()
  note?: string;
}

/**
 * Upstream (WeizeRouter) quota panel. WeizeRouter has no balance API, so admins
 * record the observed balance here; PijarAI tracks consumption and blocks a tier
 * automatically when the upstream reports insufficient balance (HTTP 402).
 */
@Controller("admin/upstream-quota")
@Roles(CustomerRole.ADMIN)
@RequirePermission(StaffPermission.QUOTA_MANAGE)
export class AdminUpstreamQuotaController {
  constructor(
    private readonly quota: UpstreamQuotaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  list() {
    return this.quota.list();
  }

  @Post()
  async setBalance(@CurrentUser() admin: AuthUser, @Body() dto: SetBalanceDto) {
    const view = await this.quota.setBalance(dto);
    await this.audit.record({
      actorType: "ADMIN",
      actorId: admin.id,
      action: "UPSTREAM_BALANCE_SET",
      entity: "UpstreamBalance",
      entityId: dto.tier,
      after: {
        balanceTokens: dto.balanceTokens,
        thresholdTokens: dto.thresholdTokens ?? null,
        note: dto.note ?? null,
      },
    });
    return view;
  }

  @Post(":tier/recover")
  async recover(@CurrentUser() admin: AuthUser, @Param("tier") tier: string) {
    const view = await this.quota.clearExhausted(tier as TokenTier);
    await this.audit.record({
      actorType: "ADMIN",
      actorId: admin.id,
      action: "UPSTREAM_QUOTA_RECOVER",
      entity: "UpstreamBalance",
      entityId: tier,
    });
    return view;
  }
}
