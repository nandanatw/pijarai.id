import { BadRequestException, Injectable } from "@nestjs/common";
import { TokenTier, type BillingComputation, type VaultBalance } from "@pijarai/types";
import { PrismaService } from "../prisma";

/**
 * Token billing.
 *
 * Customers buy one combined token pool that works for both Regular and Premium
 * models. Internally we keep a single canonical vault (tier REGULAR) that holds
 * the spendable balance; `BalanceHold.tier` / `TokenLedger.tier` / `Model.tier`
 * still record the *model* tier so routing, multiplier and upstream
 * reconciliation stay correct. The legacy PREMIUM vault is retained as a
 * zero-balance historical row (see the consolidation migration).
 *
 * Every balance mutation happens inside a transaction that takes a row lock
 * (`SELECT ... FOR UPDATE`) on the canonical vault, then appends an immutable
 * TokenLedger row.
 *
 * Debit formula:
 *   billedTokens = ceil((promptTokens + completionTokens) × multiplier)
 */
@Injectable()
export class BillingService {
  constructor(private readonly prisma: PrismaService) {}

  /** The single spendable vault for a customer. Creates it if the account predates it. */
  async canonicalVault(customerId: string) {
    const vault = await this.prisma.tokenVault.upsert({
      where: { customerId_tier: { customerId, tier: TokenTier.REGULAR } },
      update: {},
      create: { customerId, tier: TokenTier.REGULAR, balanceTokens: 0n },
    });
    return vault;
  }

  /**
   * Reserve `tokens` on a vault if `balance - activeHolds >= tokens`.
   * Returns true when the hold was created, false when balance is insufficient.
   */
  async hold(params: {
    customerId: string;
    vaultId: string;
    tier: TokenTier;
    requestId: string;
    tokens: number;
    ttlSeconds?: number;
  }): Promise<boolean> {
    const ttl = params.ttlSeconds ?? 300;
    const expiresAt = new Date(Date.now() + ttl * 1000);

    return this.prisma.$transaction(async (tx) => {
      // Serialize all hold activity on this vault. Locking the TokenVault row
      // alone does not stop two concurrent inserts into BalanceHold (which do
      // not touch that row), so a transaction-level advisory lock keyed on the
      // vault guarantees the availability subquery sees every committed hold.
      // `$executeRaw`: the lock function returns void, which `$queryRaw` cannot
      // deserialize ("Failed to deserialize column of type 'void'").
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`vault:${params.vaultId}`}))`;
      const rows = await tx.$queryRaw<
        Array<{ id: string; balanceTokens: bigint; activeHolds: bigint }>
      >`
        SELECT v."id",
               v."balanceTokens",
               COALESCE((SELECT SUM(h."tokens") FROM "BalanceHold" h
                         WHERE h."vaultId" = v."id" AND h."status" = 'ACTIVE'), 0)::bigint AS "activeHolds"
        FROM "TokenVault" v
        WHERE v."id" = ${params.vaultId}
        FOR UPDATE
      `;
      const vault = rows[0];
      if (!vault) throw new Error(`vault not found: ${params.vaultId}`);

      // SUM returns numeric; ensure both operands are BigInt before mixing.
      const available = vault.balanceTokens - BigInt(vault.activeHolds);
      if (available < BigInt(params.tokens)) return false;

      await tx.balanceHold.create({
        data: {
          customerId: params.customerId,
          vaultId: params.vaultId,
          tier: params.tier,
          requestId: params.requestId,
          tokens: BigInt(params.tokens),
          status: "ACTIVE",
          expiresAt,
        },
      });
      return true;
    });
  }

  /**
   * Settle a held request: debit actual usage, release the hold.
   * Idempotent — a second call for the same requestId is a no-op.
   */
  async settle(params: {
    requestId: string;
    billedTokens: number;
  }): Promise<{ settled: boolean; balanceAfter: bigint; debitedTokens: number }> {
    return this.prisma.$transaction(async (tx) => {
      const hold = await tx.balanceHold.findUnique({ where: { requestId: params.requestId } });
      if (!hold) throw new Error(`hold not found for request ${params.requestId}`);

      // Serialize with holds/settles on the same vault.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`vault:${hold.vaultId}`}))`;

      // Idempotency: if this request already produced a USAGE_DEBIT ledger row,
      // it was settled before — do not debit twice.
      const alreadySettled = await tx.tokenLedger.findUnique({
        where: { idempotencyKey: `usage:${params.requestId}` },
      });
      if (alreadySettled) {
        // Report the amount actually debited the first time (stored as a
        // negative ledger delta) so the caller can keep UsageRecord consistent.
        return {
          settled: false,
          balanceAfter: alreadySettled.balanceAfter,
          debitedTokens: Number(-alreadySettled.tokens),
        };
      }

      const rows = await tx.$queryRaw<Array<{ balanceTokens: bigint }>>`
        SELECT "balanceTokens" FROM "TokenVault" WHERE "id" = ${hold.vaultId} FOR UPDATE
      `;
      const vault = rows[0];
      if (!vault) throw new Error(`vault not found: ${hold.vaultId}`);

      // Debit actual usage even if the hold already expired/rotated: the request
      // consumed upstream tokens regardless. Clamp at zero so a settle whose
      // estimate under-covered the hold cannot drive the balance negative.
      const requested = BigInt(Math.max(params.billedTokens, 0));
      const debit = requested > vault.balanceTokens ? vault.balanceTokens : requested;
      const balanceAfter = vault.balanceTokens - debit;

      await tx.tokenVault.update({
        where: { id: hold.vaultId },
        data: { balanceTokens: balanceAfter },
      });

      await tx.tokenLedger.create({
        data: {
          vaultId: hold.vaultId,
          customerId: hold.customerId,
          tier: hold.tier,
          type: "USAGE_DEBIT",
          tokens: -debit,
          balanceAfter,
          refType: "usage",
          refId: params.requestId,
          idempotencyKey: `usage:${params.requestId}`,
          actorType: "SYSTEM",
        },
      });

      if (hold.status === "ACTIVE") {
        await tx.balanceHold.update({
          where: { id: hold.id },
          data: { status: "SETTLED", settledAt: new Date() },
        });
      }

      return { settled: true, balanceAfter, debitedTokens: Number(debit) };
    });
  }

  /** Release a hold without debiting (pre-token failure / aborted stream). */
  async release(requestId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const hold = await tx.balanceHold.findUnique({ where: { requestId } });
      if (!hold) return;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`vault:${hold.vaultId}`}))`;
      // Re-check after the lock and use the unique ledger key as the guard, so
      // two concurrent releases do not both execute (the second would hit the
      // unique `release:{requestId}` constraint and throw).
      const already = await tx.tokenLedger.findUnique({
        where: { idempotencyKey: `release:${requestId}` },
      });
      if (already) return;
      if (hold.status !== "ACTIVE") return;
      await tx.balanceHold.update({
        where: { id: hold.id },
        data: { status: "RELEASED", settledAt: new Date() },
      });
      await tx.tokenLedger.create({
        data: {
          vaultId: hold.vaultId,
          customerId: hold.customerId,
          tier: hold.tier,
          type: "HOLD_RELEASE",
          tokens: 0n,
          balanceAfter: (
            await tx.tokenVault.findUnique({ where: { id: hold.vaultId } })
          )?.balanceTokens ?? 0n,
          refType: "hold",
          refId: requestId,
          idempotencyKey: `release:${requestId}`,
          actorType: "SYSTEM",
        },
      });
    });
  }

  /** Credit a vault (deposit / refund / manual adjustment). Idempotent by key. */
  async credit(params: {
    customerId: string;
    vaultId: string;
    tier: TokenTier;
    tokens: number;
    type: "DEPOSIT" | "REFUND" | "ADJUSTMENT";
    auditAction?: "FINANCE_REFUND" | "FINANCE_ADJUST";
    idempotencyKey: string;
    actorType: "ADMIN" | "SYSTEM" | "CUSTOMER";
    adminId?: string;
    reason?: string;
    refType?: string;
    refId?: string;
  }): Promise<{ credited: boolean; balanceAfter: bigint }> {
    return this.prisma.$transaction(async (tx) => {
      // Lock first, then check idempotency: two concurrent calls with the same
      // key would otherwise both miss the check and race the unique insert.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`vault:${params.vaultId}`}))`;

      const existing = await tx.tokenLedger.findUnique({
        where: { idempotencyKey: params.idempotencyKey },
      });
      if (existing) {
        if (params.auditAction && (existing.vaultId !== params.vaultId || existing.type !== params.type ||
          existing.tokens !== BigInt(params.tokens) || existing.reason !== params.reason)) {
          throw new BadRequestException("Operation ID already used for a different request");
        }
        return { credited: false, balanceAfter: existing.balanceAfter };
      }

      const rows = await tx.$queryRaw<Array<{ balanceTokens: bigint }>>`
        SELECT "balanceTokens" FROM "TokenVault" WHERE "id" = ${params.vaultId} FOR UPDATE
      `;
      const vault = rows[0];
      if (!vault) throw new Error(`vault not found: ${params.vaultId}`);

      // Debits (negative adjustments) must not push the balance below zero;
      // a negative balance would let a customer consume unbilled tokens.
      const balanceAfter = vault.balanceTokens + BigInt(params.tokens);
      if (balanceAfter < 0n) {
        throw new BadRequestException("Saldo tidak cukup untuk penyesuaian debit ini");
      }
      await tx.tokenVault.update({
        where: { id: params.vaultId },
        data: { balanceTokens: balanceAfter },
      });
      await tx.tokenLedger.create({
        data: {
          vaultId: params.vaultId,
          customerId: params.customerId,
          tier: params.tier,
          type: params.type,
          tokens: BigInt(params.tokens),
          balanceAfter,
          refType: params.refType,
          refId: params.refId,
          idempotencyKey: params.idempotencyKey,
          actorType: params.actorType,
          adminId: params.adminId,
          reason: params.reason,
        },
      });
      if (params.auditAction) {
        await tx.auditLog.create({ data: {
          actorType: "ADMIN", actorId: params.adminId, action: params.auditAction,
          entity: "TokenVault", entityId: params.vaultId,
          after: { operationKey: params.idempotencyKey, tier: params.tier, tokens: params.tokens,
            reason: params.reason, balanceAfter: balanceAfter.toString() },
        } });
      }
      return { credited: true, balanceAfter };
    });
  }

  /**
   * Balances for the customer's single combined pool. Returns at most one row
   * so the wallet never splits Regular/Premium again.
   */
  async getBalances(customerId: string): Promise<VaultBalance[]> {
    const vault = await this.prisma.tokenVault.findUnique({
      where: { customerId_tier: { customerId, tier: TokenTier.REGULAR } },
    });
    if (!vault) return [];

    const holds = await this.prisma.balanceHold.aggregate({
      where: { vaultId: vault.id, status: "ACTIVE" },
      _sum: { tokens: true },
    });
    const activeHolds = Number(holds._sum.tokens ?? 0n);
    const monthUsed = await this.monthBilledTokens(vault.id);

    return [{
      tier: TokenTier.REGULAR,
      kind: "COMBINED",
      balanceTokens: Number(vault.balanceTokens),
      activeHolds,
      availableTokens: Number(vault.balanceTokens) - activeHolds,
      monthlyQuota: Number(vault.monthlyTokenQuota),
      monthUsed,
    }];
  }

  /**
   * Current calendar-month billed tokens for a vault (settled usage).
   * Used to enforce the optional monthly soft quota.
   */
  async monthBilledTokens(vaultId: string): Promise<number> {
    const start = new Date();
    start.setUTCDate(1);
    start.setUTCHours(0, 0, 0, 0);
    const agg = await this.prisma.usageRecord.aggregate({
      where: { vaultId, status: "SETTLED", settled: true, createdAt: { gte: start } },
      _sum: { billedTokens: true },
    });
    return Number(agg._sum.billedTokens ?? 0n);
  }

  /**
   * Enforce the vault's monthly quota. Returns true when the request may proceed.
   * A quota of 0 means unlimited. `additionalTokens` is the estimated hold.
   */
  async checkMonthlyQuota(
    vault: { id: string; monthlyTokenQuota: bigint },
    additionalTokens: number,
  ): Promise<{ allowed: boolean; used: number; quota: number }> {
    const quota = Number(vault.monthlyTokenQuota);
    if (quota <= 0) return { allowed: true, used: 0, quota: 0 };
    const used = await this.monthBilledTokens(vault.id);
    return { allowed: used + additionalTokens <= quota, used, quota };
  }

  /**
   * Compute billed tokens. Kept as a pure function so property tests can assert
   * `Σ ledger == balance` independently of the DB.
   */
  computeBilling(input: {
    tier: TokenTier;
    multiplier: number;
    promptTokens: number;
    completionTokens: number;
    cachedTokens: number;
    estimated: boolean;
  }): BillingComputation {
    for (const field of ["promptTokens", "completionTokens", "cachedTokens"] as const) {
      if (!Number.isSafeInteger(input[field]) || input[field] < 0) {
        throw new RangeError(`${field} must be a nonnegative safe integer`);
      }
    }
    if (!Number.isFinite(input.multiplier) || input.multiplier <= 0) {
      throw new RangeError("Multiplier must be finite and positive");
    }
    const totalTokens = input.promptTokens + input.completionTokens;
    if (!Number.isSafeInteger(totalTokens)) {
      throw new RangeError("Total usage exceeds the safe integer range");
    }
    const billedTokens = Math.ceil(totalTokens * input.multiplier);
    if (!Number.isSafeInteger(billedTokens) || billedTokens < 0) {
      throw new RangeError("Billed tokens exceed the safe integer range");
    }
    return { ...input, billedTokens };
  }
}
