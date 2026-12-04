import { Inject, Injectable, Logger } from "@nestjs/common";
import { EMAIL_PROVIDER, type EmailProvider, type SendEmailInput } from "./email-provider.port";

/**
 * Thin facade over the configured email provider. When no provider is
 * configured (e.g. local dev without BREVO_API_KEY) it logs the message instead
 * of throwing, so onboarding still works — but callers that must guarantee
 * delivery (verification) can check `isConfigured()`.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(@Inject(EMAIL_PROVIDER) private readonly provider: EmailProvider) {}

  isConfigured(): boolean {
    return this.provider.isConfigured();
  }

  async send(input: SendEmailInput): Promise<boolean> {
    if (!this.provider.isConfigured()) {
      this.logger.warn(`Email not sent (provider unconfigured): "${input.subject}" → ${input.to}`);
      return false;
    }
    await this.provider.send(input);
    return true;
  }
}
