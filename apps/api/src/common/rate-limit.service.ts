import { Inject, Injectable, Logger } from "@nestjs/common";
import type Redis from "ioredis";
import { REDIS_CLIENT } from "./redis.module";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetSeconds: number;
  limit: number;
}

/**
 * Fixed-window rate limiter backed by Redis. Increment + expiry run atomically
 * in a single Lua script so concurrent requests cannot race the window.
 */
@Injectable()
export class RateLimitService {
  private readonly logger = new Logger(RateLimitService.name);

  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  private static readonly SCRIPT = `
    local current = redis.call("INCR", KEYS[1])
    if current == 1 then
      redis.call("EXPIRE", KEYS[1], ARGV[1])
    end
    local ttl = redis.call("TTL", KEYS[1])
    return { current, ttl }
  `;

  /**
   * Consume one unit from `key`. Returns whether the request is allowed.
   * Fails open if Redis is unavailable so a cache outage cannot take down the
   * gateway (availability over strictness for rate limiting).
   */
  async consume(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
    try {
      const [count, ttl] = (await this.redis.eval(
        RateLimitService.SCRIPT,
        1,
        key,
        String(windowSeconds),
      )) as [number, number];
      const remaining = Math.max(limit - count, 0);
      return {
        allowed: count <= limit,
        remaining,
        resetSeconds: ttl > 0 ? ttl : windowSeconds,
        limit,
      };
    } catch (error) {
      this.logger.warn(`Rate limit check failed (failing open): ${(error as Error).message}`);
      return { allowed: true, remaining: limit, resetSeconds: windowSeconds, limit };
    }
  }

  /** Convenience for a sliding count used by brute-force lockouts. */
  async increment(key: string, windowSeconds: number): Promise<number> {
    try {
      const count = (await this.redis.eval(
        RateLimitService.SCRIPT,
        1,
        key,
        String(windowSeconds),
      )) as [number, number];
      return count[0];
    } catch {
      return 0;
    }
  }

  async reset(key: string): Promise<void> {
    try {
      await this.redis.del(key);
    } catch {
      // ignore
    }
  }
}
