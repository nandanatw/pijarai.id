import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { IsEmail, IsString, MinLength } from "class-validator";
import type { FastifyRequest } from "fastify";
import { AuthService } from "./auth.service";
import { CurrentUser, Public } from "./auth.guard";
import { RefreshTokenService } from "./refresh-token.service";
import { LoginLimiterService } from "../common/login-limiter.service";
import { RateLimit, RateLimitGuard } from "../common/rate-limit.guard";
import { PasswordService } from "./password.service";
import type { AuthUser } from "@pijarai/types";

class LoginDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(8)
  password!: string;
}

class RefreshDto {
  @IsString()
  refreshToken!: string;
}

class ForgotPasswordDto {
  @IsEmail()
  email!: string;
}

class ResetPasswordDto {
  @IsString()
  @MinLength(10)
  token!: string;

  @IsString()
  @MinLength(8)
  password!: string;
}

class ChangePasswordDto {
  @IsString()
  @MinLength(8)
  currentPassword!: string;

  @IsString()
  @MinLength(8)
  newPassword!: string;
}

@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly refreshTokens: RefreshTokenService,
    private readonly loginLimiter: LoginLimiterService,
    private readonly passwords: PasswordService,
  ) {}

  @Public()
  @Post("login")
  @UseGuards(RateLimitGuard)
  @RateLimit({ limit: 30, windowSeconds: 60, scope: "ip" })
  @HttpCode(200)
  async login(@Req() request: FastifyRequest, @Body() dto: LoginDto) {
    const ip = request.ip || "unknown";
    const lock = await this.loginLimiter.check(ip);
    if (lock.locked) {
      throw new HttpException(
        {
          error: {
            message: `Terlalu banyak percobaan gagal. Coba lagi dalam ${lock.retryAfter}s.`,
            type: "too_many_attempts",
          },
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    try {
      const user = await this.auth.validateCredentials(dto.email, dto.password);
      await this.loginLimiter.recordSuccess(ip);
      const accessToken = await this.auth.issueAccessToken(user);
      const refresh = await this.refreshTokens.issue(user.id);
      return { accessToken, refreshToken: refresh, user };
    } catch (error) {
      const state = await this.loginLimiter.recordFailure(ip);
      if (state.locked) {
        throw new HttpException(
          {
            error: {
              message: `Terlalu banyak percobaan gagal. Coba lagi dalam ${state.retryAfter}s.`,
              type: "too_many_attempts",
            },
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      throw new HttpException(
        {
          error: {
            message: `Email atau password salah. ${state.remainingBeforeLock} percobaan tersisa.`,
            type: "invalid_credentials",
          },
        },
        HttpStatus.UNAUTHORIZED,
      );
    }
  }

  @Public()
  @Post("refresh")
  @UseGuards(RateLimitGuard)
  @RateLimit({ limit: 60, windowSeconds: 60, scope: "ip" })
  @HttpCode(200)
  async refresh(@Body() dto: RefreshDto) {
    return this.refreshTokens.rotate(dto.refreshToken);
  }

  @Get("me")
  me(@CurrentUser() user: AuthUser) {
    return user;
  }

  /** Revoke all refresh tokens for the caller (server-side logout). */
  @Post("logout")
  @HttpCode(200)
  async logout(@CurrentUser() user: AuthUser) {
    await this.refreshTokens.revokeAll(user.id);
    return { ok: true };
  }

  /** Start a password reset. Always returns 200 to avoid account enumeration. */
  @Public()
  @Post("forgot-password")
  @UseGuards(RateLimitGuard)
  @RateLimit({ limit: 5, windowSeconds: 3600, scope: "ip" })
  @HttpCode(200)
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    await this.passwords.requestReset(dto.email);
    return { ok: true };
  }

  @Public()
  @Post("reset-password")
  @UseGuards(RateLimitGuard)
  @RateLimit({ limit: 10, windowSeconds: 3600, scope: "ip" })
  @HttpCode(200)
  async resetPassword(@Body() dto: ResetPasswordDto) {
    return this.passwords.reset(dto.token, dto.password);
  }

  @Post("change-password")
  @HttpCode(200)
  async changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    return this.passwords.change(user.id, dto.currentPassword, dto.newPassword);
  }
}
