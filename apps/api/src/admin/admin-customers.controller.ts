import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { IsEmail, IsIn, IsInt, IsOptional, IsString, IsUUID, Min, MinLength } from "class-validator";
import {
  CustomerRole,
  CustomerStatus,
  StaffPermission,
  TokenTier,
  type AuthUser,
} from "@pijarai/types";
import { PrismaService } from "../prisma";
import { BillingService } from "../billing/billing.service";
import { KeysService } from "../keys/keys.service";
import { CustomersService } from "../customers/customers.service";
import { CurrentUser, denyStaffPermission, hasStaffPermission, RequirePermission, Roles } from "../auth/auth.guard";
import { AuditService } from "./audit.service";

class SetStatusDto {
  @IsIn([CustomerStatus.ACTIVE, CustomerStatus.SUSPENDED])
  status!: CustomerStatus;
}

class SetQuotaDto {
  @IsIn([TokenTier.REGULAR, TokenTier.PREMIUM])
  tier!: TokenTier;

  @IsInt()
  @Min(0)
  monthlyQuota!: number;
}

class RefundDto {
  @IsUUID("4")
  operationId!: string;

  @IsIn([TokenTier.REGULAR, TokenTier.PREMIUM])
  tier!: TokenTier;

  @IsInt()
  @Min(1)
  tokens!: number;

  @IsString()
  reason!: string;
}

class CreateCustomerDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(2)
  name!: string;

  @IsString()
  @MinLength(8)
  password!: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  apiKeyName?: string;

  @IsOptional()
  @IsIn([TokenTier.REGULAR, TokenTier.PREMIUM])
  initialBalanceTier?: TokenTier;

  @IsOptional()
  @IsInt()
  @Min(1)
  initialBalanceTokens?: number;
}

@Controller("admin/customers")
@Roles(CustomerRole.ADMIN)
@RequirePermission(StaffPermission.CUSTOMERS_MANAGE)
export class AdminCustomersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly billing: BillingService,
    private readonly keys: KeysService,
    private readonly audit: AuditService,
    private readonly customers: CustomersService,
  ) {}

  /**
   * Create a customer from the admin panel. The admin vouches for the email, so
   * the account is created verified. Optionally mint the first API key and/or an
   * initial token balance (credited as an ADJUSTMENT, so it lands on the ledger
   * and actually increases the vault — unlike the monthly quota, which is only a
   * soft cap).
   */
  @Post()
  async create(@CurrentUser() admin: AuthUser, @Body() dto: CreateCustomerDto) {
    // Creating a customer is a customers.manage action, but minting an initial
    // balance is a money mutation and needs the explicit finance permission.
    if (dto.initialBalanceTokens && dto.initialBalanceTokens > 0 && !hasStaffPermission(admin, StaffPermission.FINANCE_MUTATE)) {
      denyStaffPermission();
    }
    const customer = await this.customers.registerByAdmin({
      email: dto.email,
      name: dto.name,
      password: dto.password,
    });
    const apiKey = dto.apiKeyName
      ? await this.keys.create(customer.id, dto.apiKeyName).catch(() => null)
      : null;

    let initialBalanceAfter: number | null = null;
    if (dto.initialBalanceTier && dto.initialBalanceTokens && dto.initialBalanceTokens > 0) {
      const vault = await this.prisma.tokenVault.findUnique({
        where: { customerId_tier: { customerId: customer.id, tier: dto.initialBalanceTier } },
      });
      if (!vault) throw new NotFoundException("Vault not found");
      const result = await this.billing.credit({
        customerId: customer.id,
        vaultId: vault.id,
        tier: dto.initialBalanceTier,
        tokens: dto.initialBalanceTokens,
        type: "ADJUSTMENT",
        idempotencyKey: `staff:${admin.id}:create:${customer.id}:${dto.initialBalanceTier}`,
        auditAction: "FINANCE_ADJUST",
        actorType: "ADMIN",
        adminId: admin.id,
        reason: "Saldo awal (dibuat admin)",
      });
      initialBalanceAfter = Number(result.balanceAfter);
    }

    await this.audit.record({
      actorType: "ADMIN",
      actorId: admin.id,
      action: "CUSTOMER_CREATE",
      entity: "Customer",
      entityId: customer.id,
      after: {
        email: customer.email,
        apiKeyCreated: Boolean(apiKey),
        initialBalance: initialBalanceAfter,
      },
    });
    return { ...customer, apiKey, initialBalanceAfter };
  }

  /** (Re)provision the customer's upstream mirror key — needed before gateway use. */
  @Post(":id/provision-key")
  async provisionMirrorKey(@CurrentUser() admin: AuthUser, @Param("id") id: string) {
    const customer = await this.prisma.customer.findUnique({ where: { id } });
    if (!customer) throw new NotFoundException("Customer not found");
    const result = await this.keys.ensureMirrorKey(id);
    await this.audit.record({
      actorType: "ADMIN",
      actorId: admin.id,
      action: "CUSTOMER_PROVISION_MIRROR_KEY",
      entity: "NineRouterKey",
      entityId: id,
      after: { nrKeyId: result.nrKeyId },
    });
    return { ok: true, nrKeyId: result.nrKeyId };
  }

  /** Set the optional monthly token quota for a customer's vault (0 = unlimited). */
  @Patch(":id/quota")
  async setQuota(
    @CurrentUser() admin: AuthUser,
    @Param("id") id: string,
    @Body() dto: SetQuotaDto,
  ) {
    const vault = await this.prisma.tokenVault.findUnique({
      where: { customerId_tier: { customerId: id, tier: dto.tier } },
    });
    if (!vault) throw new NotFoundException("Vault not found");
    await this.prisma.tokenVault.update({
      where: { id: vault.id },
      data: { monthlyTokenQuota: BigInt(dto.monthlyQuota) },
    });
    await this.audit.record({
      actorType: "ADMIN",
      actorId: admin.id,
      action: "CUSTOMER_SET_QUOTA",
      entity: "TokenVault",
      entityId: vault.id,
      after: { tier: dto.tier, monthlyQuota: dto.monthlyQuota },
    });
    return { ok: true };
  }

  /** Reset upstream access: rotate the customer's mirror 9Router key. */
  @Post(":id/reset-access")
  async resetAccess(@CurrentUser() admin: AuthUser, @Param("id") id: string) {
    const customer = await this.prisma.customer.findUnique({ where: { id } });
    if (!customer) throw new NotFoundException("Customer not found");
    const result = await this.keys.resetMirrorKey(id);
    await this.audit.record({
      actorType: "ADMIN",
      actorId: admin.id,
      action: "CUSTOMER_RESET_ACCESS",
      entity: "NineRouterKey",
      entityId: id,
      after: { nrKeyId: result.nrKeyId },
    });
    return { ok: true, nrKeyId: result.nrKeyId };
  }

  @Get(":id")
  async detail(@Param("id") id: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id },
      include: { vaults: true, apiKeys: true, nineRouterKey: true },
    });
    if (!customer) throw new NotFoundException("Customer not found");
    return {
      id: customer.id,
      email: customer.email,
      name: customer.name,
      role: customer.role,
      status: customer.status,
      emailVerified: customer.emailVerified,
      createdAt: customer.createdAt.toISOString(),
      balances: customer.vaults.map((v) => ({
        tier: v.tier,
        balanceTokens: Number(v.balanceTokens),
        monthlyQuota: Number(v.monthlyTokenQuota),
      })),
      apiKeys: customer.apiKeys.map((k) => ({
        id: k.id,
        prefix: k.prefix,
        last4: k.last4,
        name: k.name,
        status: k.status,
      })),
      hasMirrorKey: Boolean(customer.nineRouterKey),
    };
  }

  @Patch(":id/status")
  async setStatus(
    @CurrentUser() admin: AuthUser,
    @Param("id") id: string,
    @Body() dto: SetStatusDto,
  ) {
    const before = await this.prisma.customer.findUnique({ where: { id } });
    if (!before) throw new NotFoundException("Customer not found");
    const updated = await this.prisma.customer.update({
      where: { id },
      data: { status: dto.status },
    });
    await this.audit.record({
      actorType: "ADMIN",
      actorId: admin.id,
      action: "CUSTOMER_STATUS_CHANGE",
      entity: "Customer",
      entityId: id,
      before: { status: before.status },
      after: { status: updated.status },
    });
    return { ok: true, status: updated.status };
  }

  @Delete(":id")
  async remove(@CurrentUser() admin: AuthUser, @Param("id") id: string) {
    const customer = await this.prisma.customer.findUnique({ where: { id } });
    if (!customer) throw new NotFoundException("Customer not found");
    await this.prisma.customer.delete({ where: { id } });
    await this.audit.record({
      actorType: "ADMIN",
      actorId: admin.id,
      action: "CUSTOMER_DELETE",
      entity: "Customer",
      entityId: id,
      before: { email: customer.email },
    });
    return { ok: true };
  }

  /** Refund = credit back to a vault (recorded as REFUND in the ledger). */
  @Post(":id/refund")
  @RequirePermission(StaffPermission.FINANCE_MUTATE)
  async refund(
    @CurrentUser() admin: AuthUser,
    @Param("id") id: string,
    @Body() dto: RefundDto,
  ) {
    const vault = await this.prisma.tokenVault.findUnique({
      where: { customerId_tier: { customerId: id, tier: dto.tier } },
    });
    if (!vault) throw new NotFoundException("Vault not found");
    const result = await this.billing.credit({
      customerId: id,
      vaultId: vault.id,
      tier: dto.tier,
      tokens: dto.tokens,
      type: "REFUND",
      idempotencyKey: `staff:${admin.id}:${dto.operationId}`,
      auditAction: "FINANCE_REFUND",
      actorType: "ADMIN",
      adminId: admin.id,
      reason: dto.reason,
    });
    return { ok: true, balanceAfter: Number(result.balanceAfter) };
  }
}

@Controller("admin/audit")
@Roles(CustomerRole.ADMIN)
@RequirePermission(StaffPermission.AUDIT_READ)
export class AdminAuditController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(
    @Query("entity") entity?: string,
    @Query("actorId") actorId?: string,
    @Query("action") action?: string,
    @Query("from") from?: string,
    @Query("to") to?: string,
    @Query("page") page = "1",
    @Query("pageSize") pageSize = "50",
  ) {
    const take = Math.min(Number(pageSize) || 50, 200);
    const skip = (Math.max(Number(page) || 1, 1) - 1) * take;
    const fromDate = parseAuditDate(from);
    const toDate = parseAuditDate(to);
    const where = {
      ...(entity ? { entity } : {}),
      ...(actorId ? { actorId } : {}),
      ...(action ? { action } : {}),
      ...(fromDate || toDate
        ? { createdAt: { ...(fromDate ? { gte: fromDate } : {}), ...(toDate ? { lte: toDate } : {}) } }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({ where, take, skip, orderBy: { createdAt: "desc" } }),
      this.prisma.auditLog.count({ where }),
    ]);
    return {
      items: items.map((a) => ({
        id: a.id,
        actorType: a.actorType,
        actorId: a.actorId,
        action: a.action,
        entity: a.entity,
        entityId: a.entityId,
        createdAt: a.createdAt.toISOString(),
      })),
      total,
      page: Number(page),
      pageSize: take,
    };
  }
}

function parseAuditDate(value?: string): Date | undefined {
  if (!value) return undefined;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}
