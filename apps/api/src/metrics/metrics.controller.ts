import { Controller, Get, Header } from "@nestjs/common";
import { Public } from "../auth/auth.guard";
import { MetricsService } from "./metrics.service";

/**
 * Prometheus scrape endpoint. Public at the HTTP layer, but in production the
 * api container is internal-only (no published ports) — only Prometheus on the
 * Docker network can reach it.
 */
@Controller("metrics")
export class MetricsController {
  constructor(private readonly metrics: MetricsService) {}

  @Public()
  @Get()
  @Header("cache-control", "no-store")
  async scrape(): Promise<string> {
    return this.metrics.scrape();
  }
}
