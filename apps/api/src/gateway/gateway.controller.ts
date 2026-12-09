import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Inject,
  Logger,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import {
  TokenTier,
  type ChatCompletionRequest,
  type UpstreamChunk,
  type UsageCounts,
} from "@pijarai/types";
import type { UpstreamProvider } from "@pijarai/upstream";
import { PrismaService } from "../prisma";
import { BillingService } from "../billing/billing.service";
import { UPSTREAM_PROVIDER } from "../upstream/upstream.module";
import { CurrentUser, Public } from "../auth/auth.guard";
import { RateLimit, RateLimitGuard } from "../common/rate-limit.guard";
import { MetricsService } from "../metrics/metrics.service";
import { GatewayService } from "./gateway.service";
import type { AuthUser } from "@pijarai/types";

/** Upper bound on a single request body to bound hold size and upstream cost. */
const MAX_REQUEST_BYTES = 1_000_000;

/**
 * Headers for a hijacked SSE response. `reply.hijack()` bypasses Fastify's
 * onSend hooks, so @fastify/cors never adds its headers; a cross-origin
 * streaming call (console → api) would then fail the CORS check even after a
 * successful OPTIONS preflight. We echo the request origin and enable
 * credentials so the browser keeps the streaming connection.
 */
function sseHeaders(origin: string | undefined, requestId: string): Record<string, string> {
  const headers: Record<string, string> = {
    "content-type": "text/event-stream",
    "cache-control": "no-cache",
    connection: "keep-alive",
    "x-pijarai-request-id": requestId,
  };
  if (origin) {
    headers["access-control-allow-origin"] = origin;
    headers["access-control-allow-credentials"] = "true";
    headers["vary"] = "Origin";
  }
  return headers;
}

/**
 * OpenAI-compatible gateway. Auth is by customer API key (Bearer), NOT by JWT,
 * so every route here is marked @Public() to bypass the JWT guard.
 *
 * Flow: authz key → resolve model/tier → HOLD → proxy+stream → SETTLE.
 */
@Controller("v1")
export class GatewayController {
  private readonly logger = new Logger(GatewayController.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: GatewayService,
    private readonly billing: BillingService,
    private readonly metrics: MetricsService,
    @Inject(UPSTREAM_PROVIDER) private readonly upstream: UpstreamProvider,
  ) {}

  private extractBearer(request: FastifyRequest): string {
    const header = request.headers["authorization"];
    if (!header || !header.startsWith("Bearer ")) {
      throw new UnauthorizedException("Missing Authorization: Bearer <key>");
    }
    return header.slice(7);
  }

  private async vaultFor(customerId: string, tier: TokenTier) {
    const vault = await this.prisma.tokenVault.findUnique({
      where: { customerId_tier: { customerId, tier } },
    });
    if (!vault) throw new BadRequestException(`No ${tier} vault for customer`);
    return vault;
  }

  /**
   * Enforce the optional monthly soft quota on a vault. Throws 429 with a clear
   * message when the estimated request would exceed the calendar-month cap.
   */
  private async assertMonthlyQuota(
    vault: { id: string; monthlyTokenQuota: bigint },
    estimatedTokens: number,
  ): Promise<void> {
    const check = await this.billing.checkMonthlyQuota(vault, estimatedTokens);
    if (!check.allowed) {
      throw new HttpException(
        {
          error: {
            message: `Kuota bulanan tercapai (${check.used.toLocaleString("id-ID")}/${check.quota.toLocaleString("id-ID")} token). Hubungi admin atau tunggu bulan berikutnya.`,
            type: "monthly_quota_exceeded",
            code: "monthly_quota_exceeded",
          },
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /**
   * Turn an upstream failure into a client error. A 402 (insufficient upstream
   * balance) marks the tier exhausted and returns 503 (capacity), so we stop
   * selling a tier the upstream can no longer serve; anything else is a 502.
   */
  private async sendUpstreamError(
    reply: FastifyReply,
    error: unknown,
    tier: TokenTier,
    requestId: string,
    label?: string,
  ): Promise<void> {
    if (reply.sent) return;
    if ((error as { status?: number }).status === 402) {
      await this.gateway
        .handleUpstreamError(error, tier)
        .catch(() => undefined);
      reply.status(503).send({
        error: {
          message: `Kapasitas upstream untuk tier ${tier} sedang tidak tersedia. Coba lagi nanti.`,
          type: "upstream_capacity",
          code: "upstream_capacity",
          request_id: requestId,
        },
      });
      return;
    }
    // Upstream text can leak provider/model/internal detail; keep the raw cause
    // server-side (with the request id) and return a stable generic message.
    this.logger.error(
      `Upstream error${label ? ` (${label})` : ""} for ${requestId}: ${
        (error as Error)?.message ?? String(error)
      }`,
    );
    reply.status(502).send({
      error: {
        message: "Terjadi kesalahan pada upstream. Silakan coba lagi.",
        type: label ? `upstream_error:${label}` : "upstream_error",
        code: "upstream_error",
        request_id: requestId,
      },
    });
  }

  @Public()
  @Get("models")
  async models() {
    const models = await this.prisma.model.findMany({
      where: { enabled: true },
      orderBy: { upstreamModelId: "asc" },
    });
    return {
      object: "list",
      data: models.map((m) => ({
        id: m.upstreamModelId,
        object: "model",
        owned_by: m.provider,
        pijarai: {
          tier: m.tier,
          display_name: m.displayName,
          context_window: m.contextWindow,
          max_output: m.maxOutput,
        },
      })),
    };
  }

  /**
   * Session-authenticated chat for the in-console Playground. Uses the logged-in
   * user's mirror key and vault; no customer API key required. JWT guard applies
   * (route is not @Public), so this is same-origin only.
   */
  @Post("playground/chat")
  @UseGuards(RateLimitGuard)
  @RateLimit({ limit: 30, windowSeconds: 60, scope: "user" })
  async playgroundChat(
    @CurrentUser() user: AuthUser,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
    @Body() body: ChatCompletionRequest,
  ): Promise<void> {
    if (!body?.model || !Array.isArray(body.messages)) {
      throw new BadRequestException("`model` and `messages` are required");
    }
    const bodyBytes = JSON.stringify(body).length;
    if (bodyBytes > MAX_REQUEST_BYTES) {
      throw new BadRequestException(`Request too large (${bodyBytes} bytes, max ${MAX_REQUEST_BYTES})`);
    }

    const auth = await this.gateway.authenticateSession(user);
    const model = await this.gateway.resolveModel(body.model);
    await this.gateway.assertTierAvailable(model.tier);
    const vault = await this.vaultFor(auth.customer.id, model.tier);
    const requestId = `req_${randomUUID()}`;
    const defaultMaxOutput = Number(process.env.DEFAULT_MAX_OUTPUT_TOKENS ?? 1024);
    if (body.max_tokens === undefined && body.max_completion_tokens === undefined) body.max_tokens = defaultMaxOutput;
    const { tokens: holdTokens } = this.gateway.estimateHoldTokens(body, model.multiplier, defaultMaxOutput);
    await this.assertMonthlyQuota(vault, holdTokens);

    const held = await this.billing.hold({
      customerId: auth.customer.id,
      vaultId: vault.id,
      tier: model.tier,
      requestId,
      tokens: holdTokens,
    });
    if (!held) {
      reply.status(402).send({
        error: {
          message: `Saldo token vault ${model.tier} tidak cukup untuk request ini`,
          type: "insufficient_balance",
          code: "insufficient_balance",
        },
      });
      return;
    }

    const startedAt = Date.now();
    try {
      await this.prisma.usageRecord.create({
        data: {
          customerId: auth.customer.id,
          apiKeyId: null,
          model: model.upstreamModelId,
          tier: model.tier,
          vaultId: vault.id,
          multiplier: model.multiplier,
          requestId,
          status: "PENDING",
          streamed: true,
        },
      });
      await this.streamResponse(
        reply, auth, model, body, requestId, startedAt,
        request.headers["origin"] as string | undefined,
        true,
      );
    } catch (error) {
      await this.billing.release(requestId).catch(() => undefined);
      await this.prisma.usageRecord
        .update({ where: { requestId }, data: { status: "FAILED", latencyMs: Date.now() - startedAt } })
        .catch(() => undefined);
      await this.sendUpstreamError(reply, error, model.tier, requestId);
    }
  }

  @Public()
  @Post("chat/completions")
  @UseGuards(RateLimitGuard)
  @RateLimit({ limit: 60, windowSeconds: 60, scope: "apiKey" })
  async chatCompletions(
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
    @Body() body: ChatCompletionRequest,
  ): Promise<void> {
    if (!body?.model || !Array.isArray(body.messages)) {
      throw new BadRequestException("`model` and `messages` are required");
    }
    // Guard against oversized bodies that would inflate the hold estimate and
    // upstream cost (the 10MB transport cap is the outer limit).
    const bodyBytes = JSON.stringify(body).length;
    if (bodyBytes > MAX_REQUEST_BYTES) {
      throw new BadRequestException(`Request too large (${bodyBytes} bytes, max ${MAX_REQUEST_BYTES})`);
    }

    const rawKey = this.extractBearer(request);
    const auth = await this.gateway.authenticate(rawKey);
    const model = await this.gateway.resolveModel(body.model);
    await this.gateway.assertTierAvailable(model.tier);
    const vault = await this.vaultFor(auth.customer.id, model.tier);
    const requestId = `req_${randomUUID()}`;

    const defaultMaxOutput = Number(process.env.DEFAULT_MAX_OUTPUT_TOKENS ?? 1024);
    if (body.max_tokens === undefined && body.max_completion_tokens === undefined) body.max_tokens = defaultMaxOutput;
    const { tokens: holdTokens } = this.gateway.estimateHoldTokens(
      body,
      model.multiplier,
      defaultMaxOutput,
    );
    await this.assertMonthlyQuota(vault, holdTokens);

    const held = await this.billing.hold({
      customerId: auth.customer.id,
      vaultId: vault.id,
      tier: model.tier,
      requestId,
      tokens: holdTokens,
    });
    if (!held) {
      this.metrics.holdsCreated.inc({ outcome: "rejected" });
      this.metrics.observeRequest("chat", model.upstreamModelId, "insufficient_balance", 0);
      reply
        .status(402)
        .send({
          error: {
            message: `Saldo token vault ${model.tier} tidak cukup untuk request ini`,
            type: "insufficient_balance",
            code: "insufficient_balance",
          },
        });
      return;
    }
    this.metrics.holdsCreated.inc({ outcome: "accepted" });

    const startedAt = Date.now();
    const stream = Boolean(body.stream);
    try {
      // Record creation must be inside the try: a failure here would otherwise
      // leave the hold ACTIVE until TTL.
      await this.prisma.usageRecord.create({
        data: {
          customerId: auth.customer.id,
          apiKeyId: auth.apiKeyId,
          model: model.upstreamModelId,
          tier: model.tier,
          vaultId: vault.id,
          multiplier: model.multiplier,
          requestId,
          status: "PENDING",
          streamed: stream,
        },
      });

      if (stream) {
        await this.streamResponse(
          reply, auth, model, body, requestId, startedAt,
          request.headers["origin"] as string | undefined,
        );
      } else {
        await this.nonStreamResponse(reply, auth, model, body, requestId, startedAt);
      }
    } catch (error) {
      await this.billing.release(requestId).catch(() => undefined);
      await this.prisma.usageRecord.update({
        where: { requestId },
        data: { status: "FAILED", latencyMs: Date.now() - startedAt },
      }).catch(() => undefined);
      await this.sendUpstreamError(reply, error, model.tier, requestId);
    }
  }

  private async settle(
    requestId: string,
    modelTier: TokenTier,
    multiplier: number,
    usage: UsageCounts,
    estimated: boolean,
    latencyMs: number,
  ) {
    estimated = estimated || usage.estimated === true;
    const computation = this.billing.computeBilling({
      tier: modelTier,
      multiplier,
      promptTokens: usage.promptTokens,
      completionTokens: usage.completionTokens,
      cachedTokens: usage.cachedTokens,
      estimated,
    });

    // Record what was ACTUALLY debited, not the requested computed amount: the
    // settle path clamps the debit to the available balance, so writing the
    // unclamped figure here would make UsageRecord.billedTokens disagree with
    // the ledger (Σ ledger != Σ usage) and overstate billed tokens.
    const { debitedTokens } = await this.billing.settle({
      requestId,
      billedTokens: computation.billedTokens,
    });
    this.metrics.recordBilled(modelTier, estimated, debitedTokens);
    await this.prisma.usageRecord.update({
      where: { requestId },
      data: {
        promptTokens: computation.promptTokens,
        completionTokens: computation.completionTokens,
        cachedTokens: computation.cachedTokens,
        billedTokens: BigInt(debitedTokens),
        estimated,
        status: "SETTLED",
        settled: true,
        latencyMs,
      },
    });
    if (debitedTokens < computation.billedTokens) {
      this.logger.error(`Billing shortfall ${requestId}: requested=${computation.billedTokens} debited=${debitedTokens} shortfall=${computation.billedTokens - debitedTokens}`);
    }
    return {
      requestId,
      promptTokens: computation.promptTokens,
      completionTokens: computation.completionTokens,
      multiplier,
      estimated,
      debitedTokens,
    };
  }

  private async streamResponse(
    reply: FastifyReply,
    auth: { customer: { id: string }; mirrorKey: string },
    model: { upstreamModelId: string; tier: TokenTier; multiplier: number },
    body: ChatCompletionRequest,
    requestId: string,
    startedAt: number,
    origin?: string,
    playground = false,
  ): Promise<void> {
    let usage: UsageCounts | null = null;
    let outputText = "";
    const abortController = new AbortController();

    // Open the upstream stream BEFORE hijacking the reply. If it fails before
    // producing any bytes (e.g. 9Router returns 404/403/502), we can still send
    // a normal JSON error. Hijacking first would write an empty 200 with
    // `content-encoding: gzip` (set downstream by Caddy's `encode gzip`), which
    // clients report as "decompression failed" on a genuinely empty body.
    const upstreamStream = this.upstream.streamChat({
      mirrorKey: auth.mirrorKey,
      request: body,
      signal: abortController.signal,
    });
    const iterator = upstreamStream[Symbol.asyncIterator]();

    let first: IteratorResult<UpstreamChunk>;
    try {
      first = await iterator.next();
    } catch (error) {
      abortController.abort();
      await this.billing.release(requestId);
      await this.prisma.usageRecord
        .update({ where: { requestId }, data: { status: "FAILED", latencyMs: Date.now() - startedAt } })
        .catch(() => undefined);
      await this.sendUpstreamError(reply, error, model.tier, requestId);
      return;
    }

    // Upstream is open: take over the raw socket and stream SSE.
    reply.hijack();
    const replyAny = reply.raw;
    replyAny.writeHead(200, sseHeaders(origin, requestId));

    const writeChunk = (chunk: UpstreamChunk): void => {
      if (chunk.usage) usage = chunk.usage;
      if (!chunk.done) {
        outputText += extractDeltaText(chunk.data);
        replyAny.write(`data: ${chunk.data}\n\n`);
      } else if (!playground) {
        replyAny.write("data: [DONE]\n\n");
      }
    };

    try {
      writeChunk(first.value);
      for (;;) {
        const next = await iterator.next();
        if (next.done) break;
        writeChunk(next.value);
      }
    } catch (error) {
      abortController.abort();
      // Partial stream: settle what was actually delivered.
      if (outputText.length > 0) {
        const fallback = this.gateway.estimateUsage(body, outputText);
        await this.settle(requestId, model.tier, model.multiplier, fallback, true, Date.now() - startedAt);
      } else {
        await this.billing.release(requestId);
        await this.prisma.usageRecord.update({
          where: { requestId },
          data: { status: "FAILED", latencyMs: Date.now() - startedAt },
        });
      }
      replyAny.end();
      return;
    }

    try {
      const billing = await this.settle(
        requestId, model.tier, model.multiplier,
        usage ?? this.gateway.estimateUsage(body, outputText),
        !usage, Date.now() - startedAt,
      );
      if (playground) {
        // The final debit is known only after settlement, never from raw usage.
        replyAny.write(`event: pijarai.billing\ndata: ${JSON.stringify(billing)}\n\n`);
        replyAny.write("data: [DONE]\n\n");
      }
      this.metrics.observeRequest("chat", model.upstreamModelId, "success", (Date.now() - startedAt) / 1000);
    } finally {
      replyAny.end();
    }
  }

  private async nonStreamResponse(
    reply: FastifyReply,
    auth: { customer: { id: string }; mirrorKey: string },
    model: { upstreamModelId: string; tier: TokenTier; multiplier: number },
    body: ChatCompletionRequest,
    requestId: string,
    startedAt: number,
  ): Promise<void> {
    const { body: responseBody, usage } = await this.upstream.chat({
      mirrorKey: auth.mirrorKey,
      request: body,
    });

    const outputText = extractAssistantText(responseBody);
    if (usage) {
      await this.settle(requestId, model.tier, model.multiplier, usage, false, Date.now() - startedAt);
    } else {
      const fallback = this.gateway.estimateUsage(body, outputText);
      await this.settle(requestId, model.tier, model.multiplier, fallback, true, Date.now() - startedAt);
    }
    this.metrics.observeRequest("chat", model.upstreamModelId, "success", (Date.now() - startedAt) / 1000);
    reply.header("x-pijarai-request-id", requestId).send(responseBody);
  }

  // ── Additional LLM surfaces (all hold/settle the same way) ───

  @Public()
  @Post("embeddings")
  @UseGuards(RateLimitGuard)
  @RateLimit({ limit: 120, windowSeconds: 60, scope: "apiKey" })
  async embeddings(
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
    @Body() body: Record<string, unknown>,
  ): Promise<void> {
    await this.proxyRequest(request, reply, body, "/v1/embeddings", "embeddings");
  }

  @Public()
  @Post("responses")
  @UseGuards(RateLimitGuard)
  @RateLimit({ limit: 60, windowSeconds: 60, scope: "apiKey" })
  async responses(
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
    @Body() body: Record<string, unknown>,
  ): Promise<void> {
    await this.proxyRequest(request, reply, body, "/v1/responses", "responses");
  }

  @Public()
  @Post("messages")
  @UseGuards(RateLimitGuard)
  @RateLimit({ limit: 60, windowSeconds: 60, scope: "apiKey" })
  async messages(
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
    @Body() body: Record<string, unknown>,
  ): Promise<void> {
    // Anthropic-compatible surface. 9Router serves it at origin `/v1/messages`.
    await this.proxyRequest(request, reply, body, "/v1/messages", "messages");
  }

  /** Shared hold → proxy → settle flow for non-chat endpoints. */
  private async proxyRequest(
    request: FastifyRequest,
    reply: FastifyReply,
    body: Record<string, unknown>,
    upstreamPath: string,
    label: string,
  ): Promise<void> {
    if (!body?.model) throw new BadRequestException("`model` is required");

    const rawKey = this.extractBearer(request);
    const auth = await this.gateway.authenticate(rawKey);
    const model = await this.gateway.resolveModel(String(body.model));
    await this.gateway.assertTierAvailable(model.tier);
    const vault = await this.vaultFor(auth.customer.id, model.tier);
    const requestId = `req_${randomUUID()}`;

    const defaultMaxOutput = Number(process.env.DEFAULT_MAX_OUTPUT_TOKENS ?? 1024);
    if (label === "responses" && body.max_output_tokens === undefined) body.max_output_tokens = defaultMaxOutput;
    if (label === "messages" && body.max_tokens === undefined) body.max_tokens = defaultMaxOutput;
    const { tokens: holdTokens } = this.gateway.estimateHoldTokens(
      body as unknown as ChatCompletionRequest,
      model.multiplier,
      defaultMaxOutput,
    );
    await this.assertMonthlyQuota(vault, holdTokens);

    const held = await this.billing.hold({
      customerId: auth.customer.id,
      vaultId: vault.id,
      tier: model.tier,
      requestId,
      tokens: holdTokens,
    });
    if (!held) {
      reply.status(402).send({
        error: {
          message: `Saldo token vault ${model.tier} tidak cukup untuk request ini`,
          type: "insufficient_balance",
          code: "insufficient_balance",
        },
      });
      return;
    }

    const startedAt = Date.now();
    const stream = Boolean(body.stream);
    try {
      await this.prisma.usageRecord.create({
        data: {
          customerId: auth.customer.id,
          apiKeyId: auth.apiKeyId,
          model: model.upstreamModelId,
          tier: model.tier,
          vaultId: vault.id,
          multiplier: model.multiplier,
          requestId,
          status: "PENDING",
          streamed: stream,
        },
      });

      if (stream) {
        await this.proxyStreamResponse(
          reply, auth, model, body, upstreamPath, label, requestId, startedAt,
          request.headers["origin"] as string | undefined,
        );
        return;
      }

      const { body: responseBody, usage } = await this.upstream.proxyJson({
        path: upstreamPath,
        mirrorKey: auth.mirrorKey,
        body,
      });
      const outputText = extractAnyAssistantText(responseBody);
      if (usage) {
        await this.settle(requestId, model.tier, model.multiplier, usage, false, Date.now() - startedAt);
      } else {
        const fallback = this.gateway.estimateUsage(body as unknown as ChatCompletionRequest, outputText);
        await this.settle(requestId, model.tier, model.multiplier, fallback, true, Date.now() - startedAt);
      }
      reply.header("x-pijarai-request-id", requestId).send(responseBody);
    } catch (error) {
      await this.billing.release(requestId).catch(() => undefined);
      await this.prisma.usageRecord
        .update({
          where: { requestId },
          data: { status: "FAILED", latencyMs: Date.now() - startedAt },
        })
        .catch(() => undefined);
      await this.sendUpstreamError(reply, error, model.tier, requestId, label);
    }
  }

  /** SSE passthrough for the non-chat surfaces (`/v1/responses`, `/v1/messages`). */
  private async proxyStreamResponse(
    reply: FastifyReply,
    auth: { customer: { id: string }; mirrorKey: string },
    model: { upstreamModelId: string; tier: TokenTier; multiplier: number },
    body: Record<string, unknown>,
    upstreamPath: string,
    label: string,
    requestId: string,
    startedAt: number,
    origin?: string,
  ): Promise<void> {
    let usage: UsageCounts | null = null;
    let outputText = "";
    const abortController = new AbortController();

    // Open the upstream stream before hijacking (see streamResponse): a
    // pre-stream failure must be able to send a normal JSON error, not an empty
    // 200 that Caddy gzips into a "decompression failed" response.
    const upstreamStream = this.upstream.proxyStream({
      path: upstreamPath,
      mirrorKey: auth.mirrorKey,
      body,
      signal: abortController.signal,
    });
    const iterator = upstreamStream[Symbol.asyncIterator]();

    let first: IteratorResult<UpstreamChunk>;
    try {
      first = await iterator.next();
    } catch (error) {
      abortController.abort();
      await this.billing.release(requestId);
      await this.prisma.usageRecord
        .update({ where: { requestId }, data: { status: "FAILED", latencyMs: Date.now() - startedAt } })
        .catch(() => undefined);
      await this.sendUpstreamError(reply, error, model.tier, requestId, label);
      return;
    }

    reply.hijack();
    const replyAny = reply.raw;
    replyAny.writeHead(200, sseHeaders(origin, requestId));

    const writeChunk = (chunk: UpstreamChunk): void => {
      if (chunk.usage) usage = chunk.usage;
      if (!chunk.done) {
        outputText += extractAnyDeltaText(chunk.data);
        replyAny.write(`data: ${chunk.data}\n\n`);
      } else {
        replyAny.write("data: [DONE]\n\n");
      }
    };

    try {
      writeChunk(first.value);
      for (;;) {
        const next = await iterator.next();
        if (next.done) break;
        writeChunk(next.value);
      }
    } catch {
      abortController.abort();
      if (outputText.length > 0) {
        const fallback = this.gateway.estimateUsage(body as unknown as ChatCompletionRequest, outputText);
        await this.settle(requestId, model.tier, model.multiplier, fallback, true, Date.now() - startedAt);
      } else {
        await this.billing.release(requestId);
        await this.prisma.usageRecord.update({
          where: { requestId },
          data: { status: "FAILED", latencyMs: Date.now() - startedAt },
        });
      }
      replyAny.end();
      return;
    }

    if (usage) {
      await this.settle(requestId, model.tier, model.multiplier, usage, false, Date.now() - startedAt);
    } else {
      const fallback = this.gateway.estimateUsage(body as unknown as ChatCompletionRequest, outputText);
      await this.settle(requestId, model.tier, model.multiplier, fallback, true, Date.now() - startedAt);
    }
    this.metrics.observeRequest(label, model.upstreamModelId, "success", (Date.now() - startedAt) / 1000);
    replyAny.end();
  }
}

function extractDeltaText(data: string): string {
  if (data === "[DONE]") return "";
  try {
    const parsed = JSON.parse(data) as { choices?: Array<{ delta?: { content?: string } }> };
    return parsed.choices?.[0]?.delta?.content ?? "";
  } catch {
    return "";
  }
}

function extractAssistantText(body: unknown): string {
  try {
    const parsed = body as { choices?: Array<{ message?: { content?: string } }> };
    return parsed.choices?.[0]?.message?.content ?? "";
  } catch {
    return "";
  }
}

/**
 * Best-effort output text for the non-chat surfaces so a fallback estimate is
 * not always zero: OpenAI chat, Responses API, and Anthropic messages shapes.
 */
function extractAnyAssistantText(body: unknown): string {
  const chat = extractAssistantText(body);
  if (chat) return chat;
  try {
    const parsed = body as {
      output_text?: string;
      output?: Array<{ content?: Array<{ text?: string }> }>;
      content?: Array<{ text?: string }>;
    };
    if (typeof parsed.output_text === "string") return parsed.output_text;
    const fromOutput = (parsed.output ?? [])
      .flatMap((item) => item.content ?? [])
      .map((part) => part.text ?? "")
      .join("");
    if (fromOutput) return fromOutput;
    return (parsed.content ?? []).map((part) => part.text ?? "").join("");
  } catch {
    return "";
  }
}

/** Best-effort delta text for streaming non-chat surfaces. */
function extractAnyDeltaText(data: string): string {
  if (data === "[DONE]") return "";
  const chat = extractDeltaText(data);
  if (chat) return chat;
  try {
    const parsed = JSON.parse(data) as {
      delta?: { text?: string };
      delta_text?: string;
      text?: string;
    };
    return parsed.delta?.text ?? parsed.delta_text ?? parsed.text ?? "";
  } catch {
    return "";
  }
}
