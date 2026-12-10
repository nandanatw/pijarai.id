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

  private key(identity: string): string {
    return `login:fail:${identity}`;
  }

  async check(ip: string): Promise<LockState> {
    return this.checkKey(this.key(ip), ip);
  }

  async recordFailure(ip: string): Promise<LockState> {
    return this.recordFailureKey(this.key(ip), ip);
  }

  async recordSuccess(ip: string): Promise<void> {
    return this.recordSuccessKey(this.key(ip), ip);
  }

  /** Staff logins are keyed by normalized email plus IP, not IP alone. */
  async checkStaff(email: string, ip: string): Promise<LockState> {
    const identity = this.staffKey(email, ip);
    return this.checkKey(this.key(identity), identity);
  }

  async recordStaffFailure(email: string, ip: string): Promise<LockState> {
    const identity = this.staffKey(email, ip);
    return this.recordFailureKey(this.key(identity), identity);
  }

  async recordStaffSuccess(email: string, ip: string): Promise<void> {
    const identity = this.staffKey(email, ip);
    return this.recordSuccessKey(this.key(identity), identity);
  }

  private staffKey(email: string, ip: string): string {
    return `${email.trim().toLowerCase()}|${ip}`;
  }

  private async checkKey(key: string, localKey: string): Promise<LockState> {
    try {
      const count = Number((await this.redis.get(key)) ?? 0);
      const ttl = await this.redis.ttl(key);
      return this.toState(count, ttl);
    } catch {
      return this.checkLocal(localKey);
    }
  }

  private async recordFailureKey(key: string, localKey: string): Promise<LockState> {
    try {
      const count = await this.redis.incr(key);
      if (count === 1) await this.redis.expire(key, WINDOW_SECONDS);
      const ttl = await this.redis.ttl(key);
      return this.toState(count, ttl);
    } catch {
      return this.recordLocalFailure(localKey);
    }
  }

  private async recordSuccessKey(key: string, localKey: string): Promise<void> {
    // Always clear the local fallback: a failure may have been recorded there
    // while Redis was down, and Redis can be healthy again by the time the user
    // succeeds. Leaving it would keep a stale lock alive.
    this.local.delete(localKey);
    try {
      await this.redis.del(key);
    } catch {
      // Redis unavailable; the local entry is already cleared.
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
