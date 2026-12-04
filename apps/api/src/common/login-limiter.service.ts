import { Inject, Injectable } from "@nestjs/common";
import type Redis from "ioredis";
import { REDIS_CLIENT } from "./redis.module";

export interface LockState {
  locked: boolean;
  retryAfter: number;
  remainingBeforeLock: number;
}

const MAX_ATTEMPTS = 5;
const WINDOW_SECONDS = 15 * 60;

/**
 * In-memory fallback used when Redis is unavailable: brute-force protection must
 * not silently disappear if the cache is down. Best-effort per-process.
 */
@Injectable()
export class LoginLimiterService {
  private readonly local = new Map<string, { count: number; resetAt: number }>();

  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  private key(ip: string): string {
    return `login:fail:${ip}`;
  }

  async check(ip: string): Promise<LockState> {
    try {
      const count = Number((await this.redis.get(this.key(ip))) ?? 0);
      const ttl = await this.redis.ttl(this.key(ip));
      return this.toState(count, ttl);
    } catch {
      return this.checkLocal(ip);
    }
  }

  async recordFailure(ip: string): Promise<LockState> {
    try {
      const count = await this.redis.incr(this.key(ip));
      if (count === 1) await this.redis.expire(this.key(ip), WINDOW_SECONDS);
      const ttl = await this.redis.ttl(this.key(ip));
      return this.toState(count, ttl);
    } catch {
      return this.recordLocalFailure(ip);
    }
  }

  async recordSuccess(ip: string): Promise<void> {
    try {
      await this.redis.del(this.key(ip));
    } catch {
      this.local.delete(ip);
    }
  }

  private toState(count: number, ttl: number): LockState {
    if (count >= MAX_ATTEMPTS) {
      return { locked: true, retryAfter: ttl > 0 ? ttl : WINDOW_SECONDS, remainingBeforeLock: 0 };
    }
    return { locked: false, retryAfter: 0, remainingBeforeLock: MAX_ATTEMPTS - count };
  }

  private checkLocal(ip: string): LockState {
    const entry = this.local.get(ip);
    if (!entry || entry.resetAt < Date.now()) {
      this.local.delete(ip);
      return { locked: false, retryAfter: 0, remainingBeforeLock: MAX_ATTEMPTS };
    }
    const count = entry.count;
    if (count >= MAX_ATTEMPTS) {
      return {
        locked: true,
        retryAfter: Math.ceil((entry.resetAt - Date.now()) / 1000),
        remainingBeforeLock: 0,
      };
    }
    return { locked: false, retryAfter: 0, remainingBeforeLock: MAX_ATTEMPTS - count };
  }

  private recordLocalFailure(ip: string): LockState {
    const entry = this.local.get(ip);
    const count = entry && entry.resetAt > Date.now() ? entry.count + 1 : 1;
    this.local.set(ip, { count, resetAt: Date.now() + WINDOW_SECONDS * 1000 });
    return this.checkLocal(ip);
  }
}
