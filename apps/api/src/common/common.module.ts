import { Global, Module } from "@nestjs/common";
import { RedisModule } from "./redis.module";
import { CryptoService } from "./crypto.service";
import { RateLimitService } from "./rate-limit.service";
import { RateLimitGuard } from "./rate-limit.guard";
import { LoginLimiterService } from "./login-limiter.service";

/**
 * Cross-cutting infrastructure: crypto, rate limiting, login lockout. Global so
 * guards/services can be injected anywhere without re-importing.
 */
@Global()
@Module({
  imports: [RedisModule],
  providers: [CryptoService, RateLimitService, RateLimitGuard, LoginLimiterService],
  exports: [CryptoService, RateLimitService, RateLimitGuard, LoginLimiterService],
})
export class CommonModule {}
