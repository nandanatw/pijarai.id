import { Injectable } from "@nestjs/common";
import {
  Counter,
  Gauge,
  Histogram,
  Registry,
  collectDefaultMetrics,
} from "prom-client";
import { DiskService } from "../common/disk.service";

/**
 * Prometheus metrics for the gateway and billing paths. Exposed at GET /metrics
 * (internal network only in production; scraped by Prometheus).
 */
@Injectable()
export class MetricsService {
  readonly registry = new Registry();

  readonly httpRequests = new Counter({
    name: "pijarai_gateway_requests_total",
    help: "Gateway LLM requests by surface/model/tier/outcome",
    labelNames: ["surface", "model", "tier", "outcome"] as const,
    registers: [this.registry],
  });

  readonly httpDuration = new Histogram({
    name: "pijarai_gateway_request_duration_seconds",
    help: "Gateway request latency in seconds",
    labelNames: ["surface", "model"] as const,
    buckets: [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30, 60],
    registers: [this.registry],
  });

  readonly billedTokens = new Counter({
    name: "pijarai_billed_tokens_total",
    help: "Tokens billed to customers",
    labelNames: ["tier", "estimated"] as const,
    registers: [this.registry],
  });

  readonly holdsCreated = new Counter({
    name: "pijarai_holds_total",
    help: "Balance holds by outcome",
    labelNames: ["outcome"] as const,
    registers: [this.registry],
  });

  readonly deposits = new Counter({
    name: "pijarai_deposits_total",
    help: "Payment webhook events by result",
    labelNames: ["result"] as const,
    registers: [this.registry],
  });

  readonly diskUsedRatio = new Gauge({
    name: "pijarai_disk_used_ratio",
    help: "Filesystem used ratio (0-1) for the monitored path",
    labelNames: ["path"] as const,
    registers: [this.registry],
  });

  readonly staffAuthEvents = new Counter({
    name: "pijarai_staff_auth_events_total",
    help: "Staff authentication events by type/outcome",
    labelNames: ["event", "outcome"] as const,
    registers: [this.registry],
  });

  readonly staffPermissionDenied = new Counter({
    name: "pijarai_staff_permission_denied_total",
    help: "Staff admin requests denied by permission or origin gate",
    labelNames: ["reason"] as const,
    registers: [this.registry],
  });

  constructor(private readonly disk: DiskService) {
    collectDefaultMetrics({ register: this.registry });
  }

  async refreshHostMetrics(): Promise<void> {
    const usage = await this.disk.usage();
    if (usage) this.diskUsedRatio.set({ path: usage.path }, usage.usedRatio);
  }

  observeRequest(surface: string, model: string, outcome: string, seconds: number): void {
    this.httpRequests.inc({ surface, model, outcome });
    this.httpDuration.observe({ surface, model }, seconds);
  }

  recordBilled(tier: string, estimated: boolean, tokens: number): void {
    this.billedTokens.inc({ tier, estimated: String(estimated) }, tokens);
  }

  recordStaffAuth(event: "login" | "lockout" | "logout" | "revoke", outcome: "success" | "failure"): void {
    this.staffAuthEvents.inc({ event, outcome });
  }

  recordStaffDenied(reason: "permission" | "origin"): void {
    this.staffPermissionDenied.inc({ reason });
  }

  async scrape(): Promise<string> {
    await this.refreshHostMetrics();
    return this.registry.metrics();
  }

  get contentType(): string {
    return this.registry.contentType;
  }
}
