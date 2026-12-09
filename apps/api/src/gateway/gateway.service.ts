import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import {
  CustomerStatus,
  TokenTier,
  type AuthUser,
  type ChatCompletionRequest,
  type UsageCounts,
} from "@pijarai/types";
import { ESTIMATION_BUFFER_TOKENS } from "@pijarai/upstream";
import { PrismaService } from "../prisma";
import { KeysService } from "../keys/keys.service";
import { UpstreamQuotaService } from "../quota/upstream-quota.service";
import { hashApiKey } from "../common/api-key.util";

/**
 * Thrown when the upstream reports insufficient balance (HTTP 402). The gateway
 * turns this into a 503 to the customer and flags the tier as exhausted.
 */
export class UpstreamQuotaExhaustedError extends HttpException {
  constructor(public readonly tier: TokenTier) {
    super(
      {
        error: {
          message: `Kapasitas upstream untuk tier ${tier} sedang tidak tersedia. Coba lagi nanti.`,
          type: "upstream_capacity",
          code: "upstream_capacity",
        },
      },
      HttpStatus.SERVICE_UNAVAILABLE,
    );
  }
}

export interface AuthenticatedKey {
  /** Null for the session-authenticated Playground path (no API key). */
  apiKeyId: string | null;
  customer: AuthUser;
  mirrorKey: string;
}

export interface ResolvedEntitlement {
  upstreamModelId: string;
  provider: string;
  displayName: string;
  tier: TokenTier;
  multiplier: number;
  maxOutput: number | null;
}

@Injectable()
export class GatewayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly keys: KeysService,
    private readonly quota: UpstreamQuotaService,
  ) {}

  /**
   * Reject the request when the tier's upstream quota is known to be exhausted,
   * so we fail fast instead of forwarding a request that will 402 upstream.
   */
  async assertTierAvailable(tier: TokenTier): Promise<void> {
    if (await this.quota.isExhausted(tier)) {
      throw new UpstreamQuotaExhaustedError(tier);
    }
  }

  /**
   * Inspect an upstream error; if it signals insufficient balance (HTTP 402),
   * flag the tier exhausted (idempotent, sends an alert once) and rethrow as a
   * typed capacity error. Other errors are rethrown unchanged.
   */
  async handleUpstreamError(error: unknown, tier: TokenTier): Promise<never> {
    const status = (error as { status?: number }).status;
    if (status === 402) {
      await this.quota
        .markExhausted(tier, `Upstream HTTP 402 insufficient balance (${new Date().toISOString()})`)
        .catch(() => undefined);
      throw new UpstreamQuotaExhaustedError(tier);
    }
    throw error;
  }

  /** Validate a raw customer key and load the owning customer + mirror key. */
  async authenticate(rawKey: string): Promise<AuthenticatedKey> {
    const keyHash = hashApiKey(rawKey);
    const apiKey = await this.prisma.apiKey.findUnique({
      where: { keyHash },
      include: { customer: true },
    });
    if (!apiKey) throw new UnauthorizedException("Invalid API key");
    if (apiKey.status === "REVOKED") throw new UnauthorizedException("API key revoked");
    if (apiKey.status === "SUSPENDED") throw new UnauthorizedException("API key suspended");
    if (apiKey.customer.role !== 'CUSTOMER' || apiKey.customer.status !== CustomerStatus.ACTIVE) {
      throw new UnauthorizedException("Account suspended");
    }

    const mirrorKey = await this.keys.getMirrorKey(apiKey.customerId).catch(() => null);
    if (!mirrorKey) throw new UnauthorizedException("Mirror upstream key not provisioned");

    return {
      apiKeyId: apiKey.id,
      customer: {
        id: apiKey.customer.id,
        email: apiKey.customer.email,
        name: apiKey.customer.name,
        role: apiKey.customer.role as AuthUser["role"],
        status: apiKey.customer.status as AuthUser["status"],
      },
      mirrorKey,
    };
  }

  /**
   * Resolve the gateway context from a console session (JWT) instead of an API
   * key, for the in-console Playground. Requires a provisioned mirror key; a
   * NULL apiKeyId is recorded on usage so this path is distinguishable.
   */
  async authenticateSession(user: AuthUser): Promise<AuthenticatedKey> {
    const customer = await this.prisma.customer.findUnique({ where: { id: user.id } });
    if (!customer) throw new UnauthorizedException("Account not found");
    if (customer.role !== 'CUSTOMER' || customer.status !== CustomerStatus.ACTIVE) {
      throw new UnauthorizedException("Account suspended");
    }
    const mirrorKey = await this.keys.getMirrorKey(customer.id).catch(() => null);
    if (!mirrorKey) {
      throw new UnauthorizedException(
        "Mirror upstream key belum dibuat. Buka halaman API Keys untuk menyiapkannya.",
      );
    }
    return {
      apiKeyId: null,
      customer: {
        id: customer.id,
        email: customer.email,
        name: customer.name,
        role: customer.role as AuthUser["role"],
        status: customer.status as AuthUser["status"],
      },
      mirrorKey,
    };
  }

  /** Resolve model entitlement (tier + multiplier + max output). */
  async resolveModel(upstreamModelId: string): Promise<ResolvedEntitlement> {
    const model = await this.prisma.model.findUnique({ where: { upstreamModelId } });
    // A missing or disabled model is not an authentication problem; report 404 so
    // clients can distinguish "bad model id" from "bad credentials".
    if (!model) throw new NotFoundException(`Model not available: ${upstreamModelId}`);
    if (!model.enabled) throw new NotFoundException(`Model disabled: ${upstreamModelId}`);
    return {
      upstreamModelId: model.upstreamModelId,
      provider: model.provider,
      displayName: model.displayName,
      tier: model.tier as TokenTier,
      multiplier: Number(model.multiplier),
      maxOutput: model.maxOutput,
    };
  }

  /**
   * Upper-bound token estimate for the HOLD.
   * input  = ceil(JSON.stringify(body).length / 4) + estimation buffer
   * output = largest supplied output limit, or the configured default.
   * Use the conservative maximum for aliases without assuming upstream precedence.
   * The caller must forward the default cap when no output limit is supplied.
   */
  estimateHoldTokens(
    request: ChatCompletionRequest,
    multiplier: number,
    defaultMaxOutput: number,
  ): { tokens: number; inputEstimate: number; outputEstimate: number } {
    if (request.n !== undefined && request.n !== 1) {
      throw new BadRequestException("Only n=1 is supported for reserved token billing");
    }
    if (!Number.isFinite(multiplier) || multiplier <= 0) {
      throw new InternalServerErrorException("Invalid model multiplier");
    }
    let outputEstimate = 0;
    for (const field of ["max_tokens", "max_completion_tokens", "max_output_tokens"]) {
      if (!Object.prototype.hasOwnProperty.call(request, field)) continue;
      const value = request[field];
      if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
        throw new BadRequestException(`\`${field}\` must be a positive safe integer`);
      }
      outputEstimate = Math.max(outputEstimate, value);
    }
    if (outputEstimate === 0) {
      if (!Number.isSafeInteger(defaultMaxOutput) || defaultMaxOutput <= 0) {
        throw new InternalServerErrorException("Invalid default output token limit");
      }
      outputEstimate = defaultMaxOutput;
    }
    // Include the same estimation buffer used by `estimateUsage`, so the hold is
    // not short by that buffer on the fallback settle path.
    const inputEstimate = Math.ceil(JSON.stringify(request).length / 4) + ESTIMATION_BUFFER_TOKENS;
    const totalEstimate = inputEstimate + outputEstimate;
    if (!Number.isSafeInteger(inputEstimate) || inputEstimate < 0 || !Number.isSafeInteger(totalEstimate)) {
      throw new BadRequestException("Token estimate exceeds the safe integer range");
    }
    const tokens = Math.ceil(totalEstimate * multiplier);
    if (!Number.isSafeInteger(tokens) || tokens < 0) {
      throw new BadRequestException("Token hold exceeds the safe integer range");
    }
    return { tokens, inputEstimate, outputEstimate };
  }

  /**
   * Fallback usage estimator. Mirrors 9Router's conventions. The 2000-token
   * buffer is applied only when PijarAI computes usage itself; the caller must
   * mark the record `estimated=true` and reconciliation must expect the offset.
   */
  estimateUsage(request: ChatCompletionRequest, outputText: string): UsageCounts {
    const promptTokens =
      Math.ceil(JSON.stringify(request).length / 4) + ESTIMATION_BUFFER_TOKENS;
    const completionTokens = Math.floor(outputText.length / 4);
    return {
      promptTokens,
      completionTokens,
      cachedTokens: 0,
      totalTokens: promptTokens + completionTokens,
    };
  }
}
