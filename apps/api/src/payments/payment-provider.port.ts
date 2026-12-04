/**
 * Payment provider port. Tripay is the initial implementation; Duitku/Midtrans
 * slot in behind the same interface.
 */
export interface CreateInvoiceInput {
  merchantRef: string;
  amountIdr: number;
  customerName: string;
  customerEmail: string;
  description: string;
  expirySeconds?: number;
}

export interface CreatedInvoice {
  providerRef: string;
  payCode?: string;
  qrString?: string;
  checkoutUrl?: string;
  expiresAt?: string;
  raw: unknown;
}

export interface VerifiedWebhook {
  eventId: string;
  merchantRef: string;
  status: "PAID" | "EXPIRED" | "FAILED" | "PENDING";
  amountIdr: number;
  raw: unknown;
}

export interface PaymentProvider {
  readonly kind: string;
  createInvoice(input: CreateInvoiceInput): Promise<CreatedInvoice>;
  verifyWebhookSignature(rawBody: string, signatureHeader: string): boolean;
  /** Parse a webhook body into a normalized event. */
  parseWebhook(rawBody: string): VerifiedWebhook;
  /** Server-side status check — never trust the redirect. */
  getTransactionStatus(providerRef: string): Promise<{ status: string; raw: unknown }>;
}

export const PAYMENT_PROVIDER = "PAYMENT_PROVIDER";
