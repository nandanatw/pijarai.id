import { Body, Controller, Delete, Get, Inject, Param, Patch, Post } from "@nestjs/common";
import { IsBoolean, IsIn, IsNumber, IsOptional, IsString, Min } from "class-validator";
import { CustomerRole, StaffPermission, TokenTier } from "@pijarai/types";
import type { UpstreamProvider } from "@pijarai/upstream";
import { PrismaService } from "../prisma";
import { UPSTREAM_PROVIDER } from "../upstream/upstream.module";
import { RequirePermission, Roles } from "../auth/auth.guard";
import { ModelHealthService } from "./model-health.service";

class UpdateModelDto {
  @IsOptional()
  @IsIn([TokenTier.REGULAR, TokenTier.PREMIUM])
  tier?: TokenTier;

  @IsOptional()
  @IsNumber()
  @Min(0)
  multiplier?: number;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsString()
  displayName?: string;
}

@Controller("admin/models")
@Roles(CustomerRole.ADMIN)
@RequirePermission(StaffPermission.MODELS_MANAGE)
export class AdminModelsController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(UPSTREAM_PROVIDER) private readonly upstream: UpstreamProvider,
    private readonly modelHealth: ModelHealthService,
  ) {}

  @Get()
  async list() {
    const [models, enabled, disabled, prunable] = await Promise.all([
      this.prisma.model.findMany({ orderBy: [{ enabled: "desc" }, { upstreamModelId: "asc" }] }),
      this.prisma.model.count({ where: { enabled: true } }),
      this.prisma.model.count({ where: { enabled: false } }),
      this.prisma.model.count({ where: { enabled: false, disabledByAdmin: false } }),
    ]);
    return {
      counts: { total: models.length, enabled, disabled, prunable },
      models: models.map((m) => ({
        id: m.id,
        upstreamModelId: m.upstreamModelId,
        provider: m.provider,
        displayName: m.displayName,
        tier: m.tier,
        multiplier: Number(m.multiplier),
        contextWindow: m.contextWindow,
        maxOutput: m.maxOutput,
        enabled: m.enabled,
        disabledByAdmin: m.disabledByAdmin,
        syncedAt: m.syncedAt.toISOString(),
      })),
    };
  }

  /** Pull the upstream catalog and upsert into the Model table. */
  @Post("sync")
  async sync() {
    const upstreamModels = await this.upstream.listModels();
    const ids = upstreamModels.map((m) => m.id);
    // Never mass-disable the catalog from an empty/failed upstream response.
    if (ids.length === 0) {
      return { synced: 0, disabled: 0, skipped: true };
    }
    let upserted = 0;
    for (const model of upstreamModels) {
      await this.prisma.model.upsert({
        where: { upstreamModelId: model.id },
        update: {
          provider: model.provider,
          displayName: model.displayName,
          tier: model.tier,
          multiplier: model.multiplier,
          contextWindow: model.contextWindow ?? null,
          maxOutput: model.maxOutput ?? null,
          syncedAt: new Date(),
          // `enabled`/`disabledByAdmin` are intentionally untouched so a
          // deliberate admin disable is not undone by a sync.
        },
        create: {
          upstreamModelId: model.id,
          provider: model.provider,
          displayName: model.displayName,
          tier: model.tier,
          multiplier: model.multiplier,
          contextWindow: model.contextWindow ?? null,
          maxOutput: model.maxOutput ?? null,
          enabled: true,
        },
      });
      upserted += 1;
    }
    // Disable any model that is no longer offered upstream (e.g. stale seed
    // placeholders like `mimo-7b`), so the public catalog only exposes models
    // the edge will actually accept. Admin-disabled rows are left untouched.
    const disabled = await this.prisma.model.updateMany({
      where: { upstreamModelId: { notIn: ids }, enabled: true, disabledByAdmin: false },
      data: { enabled: false },
    });
    return { synced: upserted, disabled: disabled.count };
  }

  /** Delete a single model row (e.g. a stale placeholder). */
  @Delete(":id")
  async remove(@Param("id") id: string) {
    await this.prisma.model.delete({ where: { id } });
    return { ok: true };
  }

  /**
   * Start a background catalog health probe and return immediately. Poll
   * GET /admin/models/health for incremental progress.
   */
  @Post("health")
  async healthStart() {
    return this.modelHealth.start();
  }

  /** Current state of the background health probe (progress + results so far). */
  @Get("health")
  healthStatus() {
    return this.modelHealth.status();
  }

  /**
   * Delete disabled model rows that were auto-disabled by a sync (stale upstream
   * models). Rows an admin deliberately disabled are preserved, so a later sync
   * cannot resurrect them enabled.
   */
  @Post("prune-disabled")
  async pruneDisabled() {
    const result = await this.prisma.model.deleteMany({
      where: { enabled: false, disabledByAdmin: false },
    });
    return { deleted: result.count };
  }

  @Patch(":id")
  async update(@Param("id") id: string, @Body() dto: UpdateModelDto) {
    const model = await this.prisma.model.update({
      where: { id },
      data: {
        ...(dto.tier ? { tier: dto.tier } : {}),
        ...(dto.multiplier !== undefined ? { multiplier: dto.multiplier } : {}),
        ...(dto.enabled !== undefined
          ? { enabled: dto.enabled, disabledByAdmin: !dto.enabled }
          : {}),
        ...(dto.displayName ? { displayName: dto.displayName } : {}),
      },
    });
    return { ok: true, model: { id: model.id, enabled: model.enabled, tier: model.tier } };
  }
}
