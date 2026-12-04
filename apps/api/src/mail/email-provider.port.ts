/**
 * Email delivery port. Brevo (free plan, transactional email API) is the initial
 * implementation; other providers slot in behind the same interface.
 */
export interface SendEmailInput {
  to: string;
  toName?: string;
  subject: string;
  html: string;
  text?: string;
}

export interface EmailProvider {
  readonly kind: string;
  /** True when the provider is configured and able to send. */
  isConfigured(): boolean;
  send(input: SendEmailInput): Promise<void>;
}

export const EMAIL_PROVIDER = "EMAIL_PROVIDER";
