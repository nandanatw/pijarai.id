import { RetentionService } from "./retention.service";

/**
 * Usage rows are the fastest-growing table; retention must delete only old
 * SETTLED rows in bounded batches and never touch billing balances.
 */
describe("RetentionService", () => {
  function makeService(batches: string[][]) {
    let call = 0;
    const prisma = {
      usageRecord: {
        findMany: jest.fn(async () => {
          const batch = batches[call] ?? [];
          call += 1;
          return batch.map((id) => ({ id }));
        }),
        deleteMany: jest.fn(
          async (args: { where: { id: { in: string[] } } }) => ({
            count: args.where.id.in.length,
          }),
        ),
      },
    };
    return { service: new RetentionService(prisma as never), prisma };
  }

  afterEach(() => {
    delete process.env.USAGE_RETENTION_DAYS;
  });

  it("deletes settled records older than the window", async () => {
    const { service, prisma } = makeService([["a", "b"], []]);
    const result = await service.pruneUsageRecords();
    expect(result.deleted).toBe(2);
    expect(prisma.usageRecord.deleteMany).toHaveBeenCalledTimes(1);
    expect(prisma.usageRecord.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ["a", "b"] } },
    });
  });

  it("deletes nothing when no rows match", async () => {
    const { service, prisma } = makeService([[]]);
    const result = await service.pruneUsageRecords();
    expect(result.deleted).toBe(0);
    expect(prisma.usageRecord.deleteMany).not.toHaveBeenCalled();
  });

  it("is disabled when the retention window is zero", async () => {
    process.env.USAGE_RETENTION_DAYS = "0";
    const { service, prisma } = makeService([[]]);
    const result = await service.pruneUsageRecords();
    expect(result.deleted).toBe(0);
    expect(prisma.usageRecord.findMany).not.toHaveBeenCalled();
  });
});
