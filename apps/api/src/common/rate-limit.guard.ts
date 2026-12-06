import { createHash } from "node:crypto";
import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  SetMetadata,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { FastifyRequest } from "fastify";
import { RateLimitService } from "./rate-limit.service";

export const RATE_LIMIT_KEY = "rateLimit";
export interface RateLimitOptions {
  /** Requests allowed per window. */
  limit: number;
  /** Window length in seconds. */
  windowSeconds: number;
  /** How the bucket key is derived. */
  scope: "apiKey" | "ip" | "user";
}

export const RateLimit = (options: RateLimitOptions): MethodDecorator & ClassDecorator =>
  SetMetadata(RATE_LIMIT_KEY, options);

/**
 * Applies a fixed-window limit to a route. For `apiKey` scope the raw bearer key
 * is hashed (never stored raw) so a key cannot be reconstructed from Redis.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly limiter: RateLimitService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const options = this.reflector.getAllAndOverride<RateLimitOptions>(RATE_LIMIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!options) return true;

    const request = context.switchToHttp().getRequest<FastifyRequest>();
    const identity =
      options.scope === "apiKey"
        ? this.apiKeyIdentity(request)
        : options.scope === "user"
          ? this.userIdentity(request)
          : this.ipIdentity(request);

    const key = `rl:${options.scope}:${identity}:${context.getClass().name}.${context.getHandler().name}`;
    const result = await this.limiter.consume(key, options.limit, options.windowSeconds);
    if (!result.allowed) {
      throw new HttpException(
        {
          error: {
            message: `Rate limit exceeded. Retry in ${result.resetSeconds}s.`,
            type: "rate_limit_exceeded",
            code: "rate_limit_exceeded",
          },
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }

  private apiKeyIdentity(request: FastifyRequest): string {
    const header = request.headers["authorization"];
    const raw = header?.startsWith("Bearer ") ? header.slice(7) : "anonymous";
    // Hash so the raw key is never persisted in Redis.
    return createHash("sha256").update(raw).digest("hex").slice(0, 32);
  }

  private userIdentity(request: FastifyRequest): string {
    // Set by JwtAuthGuard before this guard runs on the same route.
    const user = (request as FastifyRequest & { user?: { id?: string } }).user;
    return user?.id ?? this.ipIdentity(request);
  }

  private ipIdentity(request: FastifyRequest): string {
    return request.ip || "unknown";
  }
}
