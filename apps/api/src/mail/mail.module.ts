import { Global, Module } from "@nestjs/common";
import { BrevoProvider } from "./brevo.provider";
import { MailService } from "./mail.service";
import { EMAIL_PROVIDER } from "./email-provider.port";

@Global()
@Module({
  providers: [MailService, { provide: EMAIL_PROVIDER, useClass: BrevoProvider }],
  exports: [MailService],
})
export class MailModule {}
