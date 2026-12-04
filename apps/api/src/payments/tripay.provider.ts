import { Injectable, Logger } from "@nestjs/common";
import { createHmac, timingSafeEqual } from "node:crypto";
import { ConfigService } from "@nestjs/config";
import type {
  CreateInvoiceInput,
  CreatedInvoice,
  PaymentProvider,
  VerifiedWebhook,
} from "./payment-provider.port";

/**
 * Tripay adapter. Signature = HMAC-SHA256(rawBody, privateKey) hex, sent in the
 * `X-Callback-Signature` header. Status is confirmed server-side via the
 * transaction detail endpoint — the redirect is never trusted.
 */
@Injectable()
export class TripayProvider implements PaymentProvider {
  readonly kind = "TRIPAY";
  private readonly logger = new Logger(TripayProvider.name);

  constructor(private readonly config: ConfigService) {}

  private get baseUrl(): string {
    return this.config.get<string>("tripay.baseUrl") ?? "https://tripay.co.id/api-sandbox";
  }

  private get apiKey(): string {
    return this.config.get<string>("tripay.apiKey") ?? "";
  }

  private get privateKey(): string {
    return this.config.get<string>("tripay.privateKey") ?? "";
  }

  private get merchantCode(): string {
    return this.config.get<string>("tripay.merchantCode") ?? "";
  }

  private get callbackUrl(): string {
    return this.config.get<string>("tripay.callbackUrl") ?? "";
  }

  async createInvoice(input: CreateInvoiceInput): Promise<CreatedInvoice> {
    if (!this.merchantCode) {
      throw new Error("Tripay merchant code not configured (TRIPAY_MERCHANT_CODE)");
    }
    // Tripay requires an HMAC-SHA256 signature over
    // merchant_code + merchant_ref + amount, keyed with the private key.
    const signature = createHmac("sha256", this.privateKey)
      .update(`${this.merchantCode}${input.merchantRef}${input.amountIdr}`)
      .digest("hex");
    const response = await fetch(`${this.baseUrl}/transaction/create`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${this.apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        method: "QRIS",
        merchant_ref: input.merchantRef,
        amount: input.amountIdr,
        customer_name: input.customerName,
        customer_email: input.customerEmail,
        order_items: [
          { name: input.description, price: input.amountIdr, quantity: 1 },
        ],
        // Without an explicit callback_url, Tripay will not POST payment
        // status to us and deposits would never be credited.
        callback_url: this.callbackUrl || undefined,
        return_url: this.callbackUrl || undefined,
        signature,
        expired_time: Math.floor(Date.now() / 1000) + (input.expirySeconds ?? 24 * 3600),
      }),
    });
    const payload = (await response.json()) as {
      success: boolean;
      data?: { reference: string; qr_string?: string; checkout_url?: string; expired_time?: number };
      message?: string;
    };
    if (!response.ok || !payload.success || !payload.data) {
      throw new Error(`Tripay createInvoice failed: ${payload.message ?? response.status}`);
    }
    return {
      providerRef: payload.data.reference,
      qrString: payload.data.qr_string,
      checkoutUrl: payload.data.checkout_url,
      expiresAt: payload.data.expired_time
        ? new Date(payload.data.expired_time * 1000).toISOString()
        : undefined,
      raw: payload.data,
    };
  }

  verifyWebhookSignature(rawBody: string, signatureHeader: string): boolean {
    if (!signatureHeader || !this.privateKey) return false;
    const expected = createHmac("sha256", this.privateKey).update(rawBody).digest("hex");
    const a = Buffer.from(expected);
    const b = Buffer.from(signatureHeader);
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }

  parseWebhook(rawBody: string): VerifiedWebhook {
    const parsed = JSON.parse(rawBody) as {
      reference?: string;
      merchant_ref?: string;
      status?: string;
      total_amount?: number;
      amount?: number;
    };
    return {
      eventId: String(parsed.reference ?? parsed.merchant_ref ?? ""),
      merchantRef: String(parsed.merchant_ref ?? ""),
      status: normalizeStatus(parsed.status),
      amountIdr: Number(parsed.total_amount ?? parsed.amount ?? 0),
      raw: parsed,
    };
  }

  async getTransactionStatus(providerRef: string): Promise<{ status: string; raw: unknown }> {
    const response = await fetch(`${this.baseUrl}/transaction/detail?reference=${encodeURIComponent(providerRef)}`, {
      headers: { authorization: `Bearer ${this.apiKey}` },
    });
    const payload = (await response.json()) as { success: boolean; data?: { status?: string } };
    if (!response.ok || !payload.success) {
      this.logger.warn(`Tripay status check failed for ${providerRef}`);
      return { status: "UNKNOWN", raw: payload };
    }
    return { status: String(payload.data?.status ?? "UNKNOWN"), raw: payload.data };
  }
}

function normalizeStatus(status: string | undefined): VerifiedWebhook["status"] {
  switch ((status ?? "").toUpperCase()) {
    case "PAID":
      return "PAID";
    case "EXPIRED":
      return "EXPIRED";
    case "FAILED":
      return "FAILED";
    default:
      return "PENDING";
  }
}
