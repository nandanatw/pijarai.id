import { Inject, Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { DepositStatus, PaymentProviderKind, TokenTier } from "@pijarai/types";
import { PrismaService } from "../prisma";
import { BillingService } from "../billing/billing.service";
import { MetricsService } from "../metrics/metrics.service";
import { PAYMENT_PROVIDER, type PaymentProvider } from "./payment-provider.port";

@Injectable()
export class DepositsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly billing: BillingService,
    private readonly metrics: MetricsService,
    @Inject(PAYMENT_PROVIDER) private readonly payments: PaymentProvider,
  ) {}

  async listPackages() {
    const packages = await this.prisma.tokenPackage.findMany({
      where: { active: true },
      orderBy: { sortOrder: "asc" },
    });
    return packages.map((p) => ({
      id: p.id,
      tier: p.tier,
      tokens: Number(p.tokens),
      priceIdr: p.priceIdr,
      label: p.label,
    }));
  }

  async createDeposit(customerId: string, packageId: string) {
    const pkg = await this.prisma.tokenPackage.findUnique({ where: { id: packageId } });
    if (!pkg || !pkg.active) throw new NotFoundException("Package not found");
    const customer = await this.prisma.customer.findUnique({ where: { id: customerId } });
    if (!customer) throw new NotFoundException("Customer not found");

    const merchantRef = `dep_${randomUUID()}`;
    const invoice = await this.payments.createInvoice({
      merchantRef,
      amountIdr: pkg.priceIdr,
      customerName: customer.name,
      customerEmail: customer.email,
      description: pkg.label,
    });

    const deposit = await this.prisma.deposit.create({
      data: {
        customerId,
        packageId: pkg.id,
        tier: pkg.tier,
        provider: PaymentProviderKind.TRIPAY,
        providerRef: invoice.providerRef,
        priceIdr: pkg.priceIdr,
        tokens: pkg.tokens,
        status: DepositStatus.PENDING,
        qrString: invoice.qrString,
        expiresAt: invoice.expiresAt ? new Date(invoice.expiresAt) : null,
        idempotencyKey: merchantRef,
      },
    });
    return {
      id: deposit.id,
      providerRef: deposit.providerRef,
      qrString: deposit.qrString,
      checkoutUrl: invoice.checkoutUrl,
      priceIdr: deposit.priceIdr,
      tokens: Number(deposit.tokens),
      tier: deposit.tier,
      status: deposit.status,
      expiresAt: deposit.expiresAt?.toISOString() ?? null,
    };
  }

  async listDeposits(customerId: string) {
    const deposits = await this.prisma.deposit.findMany({
      where: { customerId },
      orderBy: { createdAt: "desc" },
    });
    return deposits.map((d) => ({
      id: d.id,
      providerRef: d.providerRef,
      tier: d.tier,
      tokens: Number(d.tokens),
      priceIdr: d.priceIdr,
      status: d.status,
      createdAt: d.createdAt.toISOString(),
      paidAt: d.paidAt?.toISOString() ?? null,
    }));
  }

  /**
   * Process a verified payment webhook. Idempotent:
   *  - `PaymentWebhookEvent.eventId` unique rejects duplicate deliveries.
   *  - `TokenLedger.idempotencyKey` unique rejects duplicate credits.
   */
  async handleWebhook(
    rawBody: string,
    signature: string,
  ): Promise<{ processed: boolean; reason?: string }> {
    // Verify the signature FIRST: never persist an attacker-chosen eventId, or
    // an unsigned request could poison the unique key and block the real webhook.
    const signatureValid = this.payments.verifyWebhookSignature(rawBody, signature);
    if (!signatureValid) {
      this.metrics.deposits.inc({ result: "invalid_signature" });
      return { processed: false, reason: "invalid signature" };
    }

    let event;
    try {
      event = this.payments.parseWebhook(rawBody);
    } catch {
      throw new BadRequestException("Invalid webhook payload");
    }

    // Dedupe on terminal events. A prior RECEIVED/FAILED attempt must not
    // permanently block a later valid PAID callback (e.g. the first delivery
    // arrived before the provider reported PAID), but a PROCESSED credit or a
    // REJECTED amount-mismatch is final and must not be reprocessed.
    const existing = await this.prisma.paymentWebhookEvent.findUnique({
      where: { eventId: event.eventId },
    });
    if (existing && (existing.status === "PROCESSED" || existing.status === "REJECTED")) {
      return { processed: false, reason: "duplicate event" };
    }

    const webhookEvent = await this.prisma.paymentWebhookEvent.upsert({
      where: { eventId: event.eventId },
      create: {
        provider: PaymentProviderKind.TRIPAY,
        eventId: event.eventId,
        payload: event.raw as object,
        signatureValid: true,
        status: "RECEIVED",
      },
      update: {
        payload: event.raw as object,
        status: "RECEIVED",
        processedAt: null,
      },
    });

    // At creation we set idempotencyKey = merchantRef, so match on either.
    const deposit = await this.prisma.deposit.findFirst({
      where: {
        OR: [{ idempotencyKey: event.merchantRef }, { providerRef: event.eventId }],
      },
    });
    if (!deposit) {
      await this.prisma.paymentWebhookEvent.update({
        where: { id: webhookEvent.id },
        data: { status: "FAILED", processedAt: new Date() },
      });
      return { processed: false, reason: "deposit not found" };
    }

    if (event.status === "PAID") {
      // Never trust the callback amount: the credited tokens must correspond to
      // the exact price the customer was invoiced.
      if (event.amountIdr !== deposit.priceIdr) {
        await this.prisma.paymentWebhookEvent.update({
          where: { id: webhookEvent.id },
          data: { status: "REJECTED", processedAt: new Date() },
        });
        return { processed: false, reason: "amount mismatch" };
      }

      // Confirm the paid status server-side; the redirect/callback is advisory.
      if (deposit.providerRef) {
        const status = await this.payments.getTransactionStatus(deposit.providerRef);
        if (status.status.toUpperCase() !== "PAID") {
          return { processed: false, reason: `provider status ${status.status}` };
        }
      }

      const vault = await this.prisma.tokenVault.findUnique({
        where: { customerId_tier: { customerId: deposit.customerId, tier: deposit.tier as TokenTier } },
      });
      if (!vault) throw new BadRequestException("Customer vault missing");

      await this.billing.credit({
        customerId: deposit.customerId,
        vaultId: vault.id,
        tier: deposit.tier as TokenTier,
        tokens: Number(deposit.tokens),
        type: "DEPOSIT",
        idempotencyKey: `deposit:${deposit.id}`,
        actorType: "SYSTEM",
        refType: "deposit",
        refId: deposit.id,
      });

      await this.prisma.deposit.update({
        where: { id: deposit.id },
        data: { status: DepositStatus.PAID, paidAt: new Date() },
      });
      this.metrics.deposits.inc({ result: "paid" });
    } else if (event.status === "EXPIRED" || event.status === "FAILED") {
      this.metrics.deposits.inc({ result: event.status.toLowerCase() });
      await this.prisma.deposit.update({
        where: { id: deposit.id },
        data: { status: event.status === "EXPIRED" ? DepositStatus.EXPIRED : DepositStatus.FAILED },
      });
    } else {
      // PENDING (or any status normalizeStatus mapped to PENDING) is NOT a
      // terminal outcome. Tripay's eventId is the per-transaction `reference`,
      // which is constant across status changes, so if we marked this event
      // PROCESSED the dedupe guard above would reject the later genuine PAID
      // callback and the customer would never be credited. Leave the event
      // RECEIVED (the upsert above already reset it) so a PAID can still apply.
      this.metrics.deposits.inc({ result: "pending" });
      return { processed: false, reason: `status ${event.status}` };
    }

    await this.prisma.paymentWebhookEvent.update({
      where: { id: webhookEvent.id },
      data: { status: "PROCESSED", processedAt: new Date() },
    });
    return { processed: true };
  }
}
