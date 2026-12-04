import { Body, Controller, Post, HttpCode, UseGuards } from "@nestjs/common";
import { IsEmail, IsString, MinLength } from "class-validator";
import { CustomersService } from "./customers.service";
import { EmailVerificationService } from "./email-verification.service";
import { Public } from "../auth/auth.guard";
import { RateLimit, RateLimitGuard } from "../common/rate-limit.guard";

class RegisterDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(2)
  name!: string;

  @IsString()
  @MinLength(8)
  password!: string;
}

class VerifyDto {
  @IsString()
  @MinLength(10)
  token!: string;
}

class ResendDto {
  @IsEmail()
  email!: string;
}

@Controller("auth")
export class CustomersController {
  constructor(
    private readonly customers: CustomersService,
    private readonly emailVerification: EmailVerificationService,
  ) {}

  @Public()
  @Post("register")
  @UseGuards(RateLimitGuard)
  @RateLimit({ limit: 10, windowSeconds: 3600, scope: "ip" })
  @HttpCode(201)
  register(@Body() dto: RegisterDto) {
    return this.customers.register(dto);
  }

  @Public()
  @Post("verify-email")
  @UseGuards(RateLimitGuard)
  @RateLimit({ limit: 20, windowSeconds: 3600, scope: "ip" })
  @HttpCode(200)
  verify(@Body() dto: VerifyDto) {
    return this.emailVerification.verify(dto.token);
  }

  @Public()
  @Post("resend-verification")
  @UseGuards(RateLimitGuard)
  @RateLimit({ limit: 5, windowSeconds: 3600, scope: "ip" })
  @HttpCode(200)
  resend(@Body() dto: ResendDto) {
    return this.customers.resendVerification(dto.email);
  }
}
