import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { APP_GUARD } from "@nestjs/core";
import { AuthService } from "./auth.service";
import { AuthController } from "./auth.controller";
import { RefreshTokenService } from "./refresh-token.service";
import { PasswordService } from "./password.service";
import { JwtAuthGuard } from "./auth.guard";
import { MailModule } from "../mail/mail.module";

@Module({
  imports: [JwtModule.register({}), MailModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    RefreshTokenService,
    PasswordService,
    JwtAuthGuard,
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
  ],
  exports: [AuthService, JwtAuthGuard, RefreshTokenService],
})
export class AuthModule {}
