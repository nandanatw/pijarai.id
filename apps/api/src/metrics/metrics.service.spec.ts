import { MetricsService } from "./metrics.service";
import { DiskService } from "../common/disk.service";

const diskStub = { usage: async () => null } as unknown as DiskService;

describe("MetricsService", () => {
  it("exposes gateway counters in Prometheus format", async () => {
    const metrics = new MetricsService(diskStub);
    metrics.holdsCreated.inc({ outcome: "accepted" });
    metrics.holdsCreated.inc({ outcome: "rejected" });
    metrics.recordBilled("REGULAR", false, 123);
    metrics.observeRequest("chat", "mimo-7b", "success", 0.42);

    const text = await metrics.scrape();
    expect(text).toContain("pijarai_holds_total");
    expect(text).toContain("pijarai_billed_tokens_total");
    expect(text).toContain("pijarai_gateway_requests_total");
    expect(text).toContain('pijarai_gateway_requests_total{surface="chat",model="mimo-7b",outcome="success"} 1');
    expect(metrics.contentType).toContain("text/plain");
  });

  it("includes default process metrics", async () => {
    const metrics = new MetricsService(diskStub);
    const text = await metrics.scrape();
    expect(text).toContain("process_cpu_seconds_total");
  });

  it("exposes staff auth and denial counters", async () => {
    const metrics = new MetricsService(diskStub);
    metrics.recordStaffAuth("login", "failure");
    metrics.recordStaffAuth("lockout", "failure");
    metrics.recordStaffDenied("permission");
    metrics.recordStaffDenied("origin");

    const text = await metrics.scrape();
    expect(text).toContain('pijarai_staff_auth_events_total{event="login",outcome="failure"} 1');
    expect(text).toContain('pijarai_staff_auth_events_total{event="lockout",outcome="failure"} 1');
    expect(text).toContain('pijarai_staff_permission_denied_total{reason="permission"} 1');
    expect(text).toContain('pijarai_staff_permission_denied_total{reason="origin"} 1');
  });
});
