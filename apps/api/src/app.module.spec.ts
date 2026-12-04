import { Test } from "@nestjs/testing";
import { AppModule } from "./app.module";
import { PrismaService } from "./prisma";
import { REDIS_CLIENT } from "./jobs/redis.module";
import { JOBS_QUEUE_TOKEN } from "./jobs/queue.module";

/**
 * Verifies the full Nest dependency-injection graph resolves without a live
 * database or Redis. This catches missing providers / circular imports that a
 * plain `tsc` build cannot.
 */
describe("AppModule wiring", () => {
  const prismaStub = {
    $connect: async () => undefined,
    $disconnect: async () => undefined,
    $queryRaw: async () => [{ "?column?": 1 }],
    customer: { findUnique: async () => null },
    tokenVault: { findMany: async () => [] },
  };

  it("compiles the application context", async () => {
    process.env.DATABASE_URL = "postgresql://stub";
    process.env.ENCRYPTION_KEY = "stub-key-for-tests-only-32bytes!!";
    process.env.JWT_ACCESS_SECRET = "stub-access-secret";
    process.env.JWT_REFRESH_SECRET = "stub-refresh-secret";
    process.env.UPSTREAM_DRIVER = "mock";

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prismaStub)
      .overrideProvider(REDIS_CLIENT)
      .useValue({})
      .overrideProvider(JOBS_QUEUE_TOKEN)
      .useValue({ add: async () => undefined, close: async () => undefined })
      .compile();

    expect(moduleRef).toBeDefined();
    await moduleRef.close();
  });
});
