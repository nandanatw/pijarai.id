import { TokenTier } from "@pijarai/types";
import { DepositsService } from "./deposits.service";
import type { VerifiedWebhook } from "./payment-provider.port";

/**
 * H1 regression: Tripay's `eventId` is the per-transaction `reference`, which is
 * constant across status changes. A non-terminal `PENDING` callback must NOT be
 * recorded as PROCESSED, otherwise the later genuine `PAID` delivery hits the
 * dedupe guard and the customer is never credited.
 */
describe("DepositsService.handleWebhook", () => {
  const deposit = {
    id: "dep_1",
    customerId: "c1",
    packageId: "p1",
    tier: TokenTier.REGULAR,
    provider: "TRIPAY",
    providerRef: "REF-1",
    priceIdr: 150_000,
    tokens: 1_000_000n,
    status: "PENDING",
    qrString: null,
    expiresAt: null,
    paidAt: null,
    idempotencyKey: "dep_1",
    createdAt: new Date(),
  };

  interface EventRow {
    id: string;
    eventId: string;
    status: string;
    payload: unknown;
    processedAt: Date | null;
  }

  function setup(initialStatus: string | null = null) {
    const events = new Map<string, EventRow>();
    let seq = 0;
    if (initialStatus) {
      events.set("REF-1", { id: "evt_0", eventId: "REF-1", status: initialStatus, payload: {}, processedAt: new Date() });
    }

    const prisma = {
      paymentWebhookEvent: {
        findUnique: async ({ where }: { where: { eventId: string } }) => events.get(where.eventId) ?? null,
        upsert: async ({ where, create, update }: {
          where: { eventId: string };
          create: { eventId: string; payload: unknown };
          update: { payload: unknown };
        }) => {
          const existing = events.get(where.eventId);
          if (existing) {
            existing.payload = update.payload;
            existing.status = "RECEIVED";
            existing.processedAt = null;
            return existing;
          }
          const row: EventRow = {
            id: `evt_${++seq}`,
            eventId: create.eventId,
            status: "RECEIVED",
            payload: create.payload,
            processedAt: null,
          };
          events.set(where.eventId, row);
          return row;
        },
        update: async ({ where, data }: { where: { id: string }; data: { status: string; processedAt?: Date | null } }) => {
          for (const e of events.values()) {
            if (e.id === where.id) {
              e.status = data.status;
              e.processedAt = data.processedAt ?? e.processedAt;
            }
          }
          return {};
        },
      },
      deposit: {
        findFirst: jest.fn(async () => deposit),
        update: jest.fn(async () => deposit),
      },
      tokenVault: { findUnique: jest.fn(async () => ({ id: "v1" })) },
    };

    const billing = {
      credit: jest.fn(async () => ({ credited: true, balanceAfter: deposit.tokens })),
      canonicalVault: jest.fn(async () => ({ id: "v1" })),
    };
    const metrics = { deposits: { inc: jest.fn() } };
    const payments = {
      verifyWebhookSignature: jest.fn(() => true),
      parseWebhook: jest.fn<VerifiedWebhook, [string]>(),
      getTransactionStatus: jest.fn(async () => ({ status: "PAID", raw: {} })),
    };

    const service = new DepositsService(
      prisma as never,
      billing as never,
      metrics as never,
      payments as never,
    );
    return { service, prisma, billing, metrics, payments, events };
  }

  function webhook(status: VerifiedWebhook["status"], amountIdr = deposit.priceIdr): VerifiedWebhook {
    return { eventId: "REF-1", merchantRef: "dep_1", status, amountIdr, raw: { reference: "REF-1" } };
  }

  it("leaves a PENDING event non-terminal so a later PAID can credit", async () => {
    const { service, billing, payments, events } = setup();
    payments.parseWebhook.mockReturnValue(webhook("PENDING"));

    const first = await service.handleWebhook("{}", "sig");
    expect(first).toEqual({ processed: false, reason: "status PENDING" });
    expect(billing.credit).not.toHaveBeenCalled();
    expect(events.get("REF-1")?.status).toBe("RECEIVED");

    payments.parseWebhook.mockReturnValue(webhook("PAID"));
    const second = await service.handleWebhook("{}", "sig");
    expect(second).toEqual({ processed: true });
    expect(billing.credit).toHaveBeenCalledTimes(1);
    expect(billing.credit).toHaveBeenCalledWith(
      expect.objectContaining({ idempotencyKey: `deposit:${deposit.id}` }),
    );
    expect(events.get("REF-1")?.status).toBe("PROCESSED");
  });

  it("rejects a duplicate PAID once the event is PROCESSED", async () => {
    const { service, billing, payments } = setup("PROCESSED");
    payments.parseWebhook.mockReturnValue(webhook("PAID"));

    const result = await service.handleWebhook("{}", "sig");
    expect(result).toEqual({ processed: false, reason: "duplicate event" });
    expect(billing.credit).not.toHaveBeenCalled();
  });

  it("marks a PAID amount mismatch REJECTED and never credits", async () => {
    const { service, billing, payments, events } = setup();
    payments.parseWebhook.mockReturnValue(webhook("PAID", deposit.priceIdr - 1));

    const result = await service.handleWebhook("{}", "sig");
    expect(result).toEqual({ processed: false, reason: "amount mismatch" });
    expect(billing.credit).not.toHaveBeenCalled();
    expect(events.get("REF-1")?.status).toBe("REJECTED");
  });

  it("does not credit when the server-side provider status is not PAID", async () => {
    const { service, billing, payments } = setup();
    payments.parseWebhook.mockReturnValue(webhook("PAID"));
    payments.getTransactionStatus.mockResolvedValue({ status: "PENDING", raw: {} });

    const result = await service.handleWebhook("{}", "sig");
    expect(result.processed).toBe(false);
    expect(billing.credit).not.toHaveBeenCalled();
  });
});
