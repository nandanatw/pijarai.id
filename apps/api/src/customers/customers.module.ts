import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { KeysModule } from "../keys/keys.module";
import { MailModule } from "../mail/mail.module";
import { CustomersService } from "./customers.service";
import { CustomersController } from "./customers.controller";
import { EmailVerificationService } from "./email-verification.service";

@Module({
  imports: [AuthModule, KeysModule, MailModule],
  controllers: [CustomersController],
  providers: [CustomersService, EmailVerificationService],
  exports: [CustomersService, EmailVerificationService],
})
export class CustomersModule {}
