import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { APP_GUARD } from "@nestjs/core";
import { AuthService } from "./auth.service";
import { AuthController } from "./auth.controller";
import { RefreshTokenService } from "./refresh-token.service";
import { PasswordService } from "./password.service";
import { GoogleAuthService } from "./google-auth.service";
import { GoogleAuthController } from "./google-auth.controller";
import { JwtAuthGuard } from "./auth.guard";
import { MailModule } from "../mail/mail.module";
import { KeysModule } from "../keys/keys.module";

@Module({
  imports: [JwtModule.register({}), MailModule, KeysModule],
  controllers: [AuthController, GoogleAuthController],
  providers: [
    AuthService,
    RefreshTokenService,
    PasswordService,
    GoogleAuthService,
    JwtAuthGuard,
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
  ],
  exports: [AuthService, JwtAuthGuard, RefreshTokenService, GoogleAuthService],
})
export class AuthModule {}
