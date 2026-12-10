import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Logger,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Min } from "class-validator";
import { CustomerRole, ProviderConfigKind, StaffPermission, TokenTier, type AuthUser } from "@pijarai/types";
import { PrismaService } from "../prisma";
import { CryptoService } from "../common/crypto.service";
import { CurrentUser, RequirePermission, Roles } from "../auth/auth.guard";
import { AuditService } from "./audit.service";
import { ProviderRegistrationService } from "./provider-registration.service";
import { UPSTREAM_PROVIDER } from "../upstream/upstream.module";
import type { UpstreamProvider } from "@pijarai/upstream";

class UpsertPackageDto {
  @IsIn([TokenTier.REGULAR, TokenTier.PREMIUM])
  tier!: TokenTier;

  @IsInt()
  @Min(1)
  tokens!: number;

  @IsInt()
  @Min(0)
  priceIdr!: number;

  @IsString()
  label!: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @IsInt()
  sortOrder?: number;
}

@Controller("admin/packages")
@Roles(CustomerRole.ADMIN)
@RequirePermission(StaffPermission.FINANCE_READ)
export class AdminPackagesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list() {
    const packages = await this.prisma.tokenPackage.findMany({ orderBy: { sortOrder: "asc" } });
    // BigInt is not JSON-serializable; expose token counts as numbers.
    return packages.map((p) => ({ ...p, tokens: Number(p.tokens) }));
  }

  @Post()
  @RequirePermission(StaffPermission.FINANCE_MUTATE)
  async create(@Body() dto: UpsertPackageDto) {
    return this.prisma.tokenPackage.create({
      data: {
        tier: dto.tier,
        tokens: BigInt(dto.tokens),
        priceIdr: dto.priceIdr,
        label: dto.label,
        active: dto.active ?? true,
        sortOrder: dto.sortOrder ?? 0,
      },
    });
  }

  @Patch(":id")
  @RequirePermission(StaffPermission.FINANCE_MUTATE)
  async update(
    @Param("id") id: string,
    @Body() dto: Partial<UpsertPackageDto>,
  ) {
    return this.prisma.tokenPackage.update({
      where: { id },
      data: {
        ...(dto.tier ? { tier: dto.tier } : {}),
        ...(dto.tokens ? { tokens: BigInt(dto.tokens) } : {}),
        ...(dto.priceIdr !== undefined ? { priceIdr: dto.priceIdr } : {}),
        ...(dto.label ? { label: dto.label } : {}),
        ...(dto.active !== undefined ? { active: dto.active } : {}),
        ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
      },
    });
  }
}

class ConnectProviderDto {
  @IsString()
  baseUrl!: string;

  /** Legacy single key — applies to both tiers when the per-tier fields are blank. */
  @IsOptional()
  @IsString()
  secret?: string;

  @IsOptional()
  @IsString()
  regularSecret?: string;

  @IsOptional()
  @IsString()
  premiumSecret?: string;

  @IsOptional()
  @IsString()
  routerAdminPassword?: string;
}

class UpsertProviderDto {
  @IsIn([ProviderConfigKind.WEIZEROUTER_MASTER, ProviderConfigKind.NINEROUTER_ADMIN])
  kind!: ProviderConfigKind;

  @IsOptional()
  @IsIn([TokenTier.REGULAR, TokenTier.PREMIUM])
  tier?: TokenTier;

  @IsString()
  secret!: string;
}

@Controller("admin/providers")
@Roles(CustomerRole.ADMIN)
@RequirePermission(StaffPermission.PROVIDERS_MANAGE)
export class AdminProvidersController {
  private readonly logger = new Logger(AdminProvidersController.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly registration: ProviderRegistrationService,
    @Inject(UPSTREAM_PROVIDER) private readonly upstream: UpstreamProvider,
  ) {}

  @Get("settings")
  settings() {
    return this.registration.settings();
  }

  /**
   * Probe the 9Router health endpoint (internal `/api/health`), not an inference
   * test. Returns up/down so an admin can distinguish "not configured" from
   * "configured but unreachable".
   */
  @Get("health")
  async health() {
    const health = await this.upstream.health().catch(() => ({ ok: false, detail: "error" }));
    return health;
  }

  @Post("connect")
  async connect(@CurrentUser() admin: AuthUser, @Body() dto: ConnectProviderDto) {
    const result = await this.registration.connect({
      baseUrl: dto.baseUrl,
      secret: dto.secret,
      regularSecret: dto.regularSecret,
      premiumSecret: dto.premiumSecret,
      routerAdminPassword: dto.routerAdminPassword,
    });
    try {
      await this.audit.record({
        actorType: "ADMIN",
        actorId: admin.id,
        action: "PROVIDER_CONNECT",
        entity: "ProviderConfig",
        after: {
          registered: result.results.map((r) => ({ tier: r.tier, nodeId: r.nodeId })),
          failedTiers: result.errors.map((e) => e.tier),
        },
      });
    } catch {
      // Registration already committed; do not misreport it as a failed save.
      this.logger.error(`PROVIDER_CONNECT audit failed for admin ${admin.id}`);
    }
    return result;
  }

  @Get()
  async list() {
    const configs = await this.prisma.providerConfig.findMany();
    return configs.map((c) => ({
      id: c.id,
      kind: c.kind,
      tier: c.tier,
      status: c.status,
      lastCheckedAt: c.lastCheckedAt?.toISOString() ?? null,
      // Never return the secret itself.
      configured: c.valueCiphertext.length > 0,
    }));
  }

  @Post()
  async upsert(@CurrentUser() admin: AuthUser, @Body() dto: UpsertProviderDto) {
    const ciphertext = this.crypto.encrypt(dto.secret);
    const existing = await this.prisma.providerConfig.findFirst({
      where: { kind: dto.kind, tier: dto.tier ?? null },
    });
    const record = existing
      ? await this.prisma.providerConfig.update({
          where: { id: existing.id },
          data: { valueCiphertext: ciphertext, status: "configured" },
        })
      : await this.prisma.providerConfig.create({
          data: {
            kind: dto.kind,
            tier: dto.tier ?? null,
            valueCiphertext: ciphertext,
            status: "configured",
          },
        });
    await this.audit.record({
      actorType: "ADMIN",
      actorId: admin.id,
      action: "PROVIDER_CONFIG_UPSERT",
      entity: "ProviderConfig",
      entityId: record.id,
      after: { kind: dto.kind, tier: dto.tier ?? null },
    });
    return { ok: true, id: record.id };
  }

  /**
   * Delete a stored provider config (master key / router admin). A WEIZEROUTER
   * master-key config that is still registered remotely is deleted locally only;
   * the 9Router node/connection is left in place (reconnect recreates it).
   */
  @Delete(":id")
  async remove(@CurrentUser() admin: AuthUser, @Param("id") id: string) {
    const existing = await this.prisma.providerConfig.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("Provider config not found");
    await this.prisma.providerConfig.delete({ where: { id } });
    await this.audit.record({
      actorType: "ADMIN",
      actorId: admin.id,
      action: "PROVIDER_CONFIG_DELETE",
      entity: "ProviderConfig",
      entityId: id,
      after: { kind: existing.kind, tier: existing.tier },
    });
    return { ok: true };
  }

  /** Register the stored WeizeRouter master keys into 9Router (both vaults). */
  @Post("register")
  async register(@CurrentUser() admin: AuthUser) {
    const result = await this.registration.registerAll();
    await this.audit.record({
      actorType: "ADMIN",
      actorId: admin.id,
      action: "PROVIDER_REGISTER",
      entity: "ProviderConfig",
      after: {
        registered: result.results.map((r) => ({ tier: r.tier, nodeId: r.nodeId })),
        errors: result.errors,
      },
    });
    return result;
  }
}

@Controller("admin/reconciliation")
@Roles(CustomerRole.ADMIN)
@RequirePermission(StaffPermission.RECONCILIATION_READ)
export class AdminReconciliationController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@Query("runId") runId?: string) {
    const runs = await this.prisma.reconciliationRun.findMany({
      orderBy: { startedAt: "desc" },
      take: 20,
      include: { diffs: true },
    });
    if (runId) {
      const run = runs.find((r) => r.id === runId);
      return run ?? null;
    }
    return runs.map((r) => ({
      id: r.id,
      startedAt: r.startedAt.toISOString(),
      finishedAt: r.finishedAt?.toISOString() ?? null,
      status: r.status,
      diffCount: r.diffs.length,
    }));
  }
}

@Controller("admin/support")
@Roles(CustomerRole.ADMIN)
@RequirePermission(StaffPermission.SUPPORT_MANAGE)
export class AdminSupportController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list() {
    return this.prisma.supportTicket.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { messages: true },
    });
  }
}
