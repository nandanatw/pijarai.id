import { Controller, Get, ServiceUnavailableException } from "@nestjs/common";
import { HealthCheck, HealthCheckService, type HealthIndicatorResult } from "@nestjs/terminus";
import { PrismaService } from "../prisma";
import { Public } from "../auth/auth.guard";

@Controller("health")
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  @HealthCheck()
  check() {
    return this.health.check([
      async (): Promise<HealthIndicatorResult> => {
        await this.prisma.$queryRaw`SELECT 1`;
        return { database: { status: "up" } };
      },
    ]);
  }

  @Get("live")
  @Public()
  liveness() {
    return { ok: true };
  }

  /**
   * Public readiness probe for the container healthcheck: verifies the database
   * is actually reachable, so a DB-down API is reported unhealthy (unlike the
   * pure liveness probe). Returns 200/503 with no sensitive detail.
   */
  @Get("ready")
  @Public()
  async readiness() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { ok: true };
    } catch {
      throw new ServiceUnavailableException({ ok: false, reason: "database_unavailable" });
    }
  }
}
