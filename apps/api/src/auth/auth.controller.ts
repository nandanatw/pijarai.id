import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Post,
  Req,
} from "@nestjs/common";
import { IsEmail, IsString, MinLength } from "class-validator";
import type { FastifyRequest } from "fastify";
import { AuthService } from "./auth.service";
import { CurrentUser, Public } from "./auth.guard";
import { RefreshTokenService } from "./refresh-token.service";
import { LoginLimiterService } from "../common/login-limiter.service";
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

@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly refreshTokens: RefreshTokenService,
    private readonly loginLimiter: LoginLimiterService,
  ) {}

  @Public()
  @Post("login")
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
  @HttpCode(200)
  async refresh(@Body() dto: RefreshDto) {
    return this.refreshTokens.rotate(dto.refreshToken);
  }

  @Get("me")
  me(@CurrentUser() user: AuthUser) {
    return user;
  }
}
