import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { EmailProvider, SendEmailInput } from "./email-provider.port";

/**
 * Brevo transactional email adapter (https://api.brevo.com/v3/smtp/email).
 * Free plan is sufficient for verification emails. The API key is passed via the
 * `api-key` header; sender must be a verified sender in the Brevo account.
 */
@Injectable()
export class BrevoProvider implements EmailProvider {
  readonly kind = "BREVO";
  private readonly logger = new Logger(BrevoProvider.name);

  constructor(private readonly config: ConfigService) {}

  private get apiKey(): string {
    return this.config.get<string>("brevo.apiKey") ?? "";
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  async send(input: SendEmailInput): Promise<void> {
    if (!this.isConfigured()) {
      throw new Error("Brevo is not configured (BREVO_API_KEY missing)");
    }
    const senderEmail = this.config.get<string>("brevo.senderEmail") ?? "no-reply@pijarai.id";
    const senderName = this.config.get<string>("brevo.senderName") ?? "PijarAI";

    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": this.apiKey,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        sender: { email: senderEmail, name: senderName },
        to: [{ email: input.to, ...(input.toName ? { name: input.toName } : {}) }],
        subject: input.subject,
        htmlContent: input.html,
        ...(input.text ? { textContent: input.text } : {}),
      }),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      this.logger.error(`Brevo send failed (${response.status}): ${text.slice(0, 300)}`);
      throw new Error(`Brevo send failed (${response.status})`);
    }
  }
}
