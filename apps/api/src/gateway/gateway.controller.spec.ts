import { GatewayController } from "./gateway.controller";
import { TokenTier, type UpstreamChunk } from "@pijarai/types";

/**
 * Regression tests for `streamResponse`. The bug: the reply was hijacked and a
 * 200 SSE header written BEFORE the upstream stream was opened, so a
 * pre-stream upstream failure (9Router 404/403/502) produced an empty 200 that
 * Caddy gzips → clients saw "decompression failed". The fix opens the upstream
 * first so a failure before any byte returns a normal JSON error.
 */
describe("GatewayController streamResponse", () => {
  type Reply = {
    readonly sent: boolean;
    hijacked: boolean;
    statusCode: number | null;
    body: unknown;
    ended: boolean;
    status(code: number): Reply;
    send(payload: unknown): void;
    hijack(): void;
    raw: {
      writeHead(code: number, headers: Record<string, string>): void;
      write(chunk: string): void;
      end(): void;
      written: string[];
      statusCode: number | null;
      headers: Record<string, string> | null;
    };
  };

  function makeReply(): Reply {
    const reply: Reply = {
      get sent() { return reply.hijacked || reply.statusCode !== null; },
      hijacked: false,
      statusCode: null,
      body: undefined,
      ended: false,
      status(code: number) {
        reply.statusCode = code;
        return reply;
      },
      send(payload: unknown) {
        reply.body = payload;
      },
      hijack() {
        reply.hijacked = true;
      },
      raw: {
        written: [] as string[],
        statusCode: null,
        headers: null,
        writeHead(code: number, headers: Record<string, string>) {
          reply.raw.statusCode = code;
          reply.raw.headers = headers;
        },
        write(chunk: string) {
          reply.raw.written.push(chunk);
        },
        end() {
          reply.ended = true;
        },
      },
    };
    return reply;
  }

  function makeController(upstream: { streamChat: () => AsyncIterable<UpstreamChunk> }) {
    const billing = {
      hold: jest.fn(async () => true),
      checkMonthlyQuota: jest.fn(async () => ({ allowed: true })),
      release: jest.fn(async () => undefined),
      canonicalVault: jest.fn(async () => ({ id: "v1", monthlyTokenQuota: 0n, tier: TokenTier.REGULAR })),
      settle: jest.fn(async (input: { billedTokens: number }) => ({
        settled: true,
        balanceAfter: 0n,
        debitedTokens: input.billedTokens,
      })),
      computeBilling: jest.fn((input: { promptTokens: number; completionTokens: number }) => ({
        ...input,
        billedTokens: input.promptTokens + input.completionTokens,
      })),
    };
    const prisma = {
      usageRecord: { create: jest.fn(async (_input: { data: { requestId: string } }) => ({})), update: jest.fn(async () => ({})) },
      tokenVault: {
        findUnique: jest.fn(async () => ({ id: "v1", monthlyTokenQuota: 0n })),
        upsert: jest.fn(async () => ({ id: "v1", monthlyTokenQuota: 0n, tier: TokenTier.REGULAR })),
      },
    };
    const metrics = { observeRequest: jest.fn(), recordBilled: jest.fn(), holdsCreated: { inc: jest.fn() } };
    const gateway = {
      authenticateSession: jest.fn(async () => auth),
      authenticate: jest.fn(async () => auth),
      resolveModel: jest.fn(async () => model),
      assertTierAvailable: jest.fn(async () => undefined),
      estimateHoldTokens: jest.fn(() => ({ tokens: 3000 })),
      estimateUsage: jest.fn(() => ({ promptTokens: 1, completionTokens: 1, cachedTokens: 0 })),
    };
    const controller = new GatewayController(
      prisma as never,
      gateway as never,
      billing as never,
      metrics as never,
      upstream as never,
    );
    return { controller, billing, prisma, metrics, gateway };
  }

  const model = { upstreamModelId: "weizerouter-regular/wz/x", tier: TokenTier.REGULAR, multiplier: 1 };
  const auth = { customer: { id: "c1" }, mirrorKey: "sk-mirror" };
  const body = { model: "m", messages: [{ role: "user", content: "hi" }] } as never;

  const request = { headers: { origin: "https://console.example", authorization: "Bearer sk-test" } } as never;

  it.each([500, 0])("emits Playground actual debit %i after settlement and before one DONE", async (debitedTokens) => {
    const upstream = {
      async *streamChat(): AsyncIterable<UpstreamChunk> {
        yield { data: '{"choices":[{"delta":{"content":"ok"}}]}', done: false };
        yield { data: "[DONE]", done: true, usage: { promptTokens: 1000, completionTokens: 500, cachedTokens: 0, totalTokens: 1500 } };
      },
    };
    const { controller, billing, prisma, gateway } = makeController(upstream);
    gateway.resolveModel.mockResolvedValue({ ...model, multiplier: 2 });
    billing.computeBilling.mockReturnValue({ promptTokens: 1000, completionTokens: 500, billedTokens: 3000 });
    const reply = makeReply();
    billing.settle.mockImplementation(async () => {
      expect(reply.raw.written.join("")).not.toMatch(/pijarai\.billing|\[DONE\]/);
      return { settled: true, balanceAfter: 0n, debitedTokens };
    });
    prisma.usageRecord.update.mockImplementation(async () => {
      expect(reply.raw.written.join("")).not.toMatch(/pijarai\.billing|\[DONE\]/);
      return {};
    });

    await controller.playgroundChat({} as never, request, reply as never, body);

    const requestId = prisma.usageRecord.create.mock.calls[0]![0].data.requestId;
    expect(billing.settle).toHaveBeenCalledWith({ requestId, billedTokens: 3000 });
    expect(prisma.usageRecord.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ billedTokens: BigInt(debitedTokens), status: "SETTLED" }),
    }));
    expect(reply.raw.written.slice(-2)).toEqual([
      `event: pijarai.billing\ndata: ${JSON.stringify({ requestId, promptTokens: 1000, completionTokens: 500, multiplier: 2, estimated: false, debitedTokens })}\n\n`,
      "data: [DONE]\n\n",
    ]);
    expect(reply.raw.written.filter((chunk) => chunk.includes("[DONE]"))).toHaveLength(1);
    expect(reply.raw.headers).toMatchObject({
      "access-control-allow-origin": "https://console.example",
      "access-control-allow-credentials": "true",
      vary: "Origin",
    });
    expect(reply.ended).toBe(true);
  });

  it("labels fallback usage as estimated in the final Playground event", async () => {
    const { controller } = makeController({
      async *streamChat(): AsyncIterable<UpstreamChunk> {
        yield { data: '{"choices":[{"delta":{"content":"ok"}}]}', done: false };
        yield { data: "[DONE]", done: true };
      },
    });
    const reply = makeReply();
    await controller.playgroundChat({} as never, request, reply as never, body);
    const event = reply.raw.written.find((chunk) => chunk.startsWith("event: pijarai.billing\n"));
    expect(event).toBeDefined();
    expect(JSON.parse(event!.split("data: ")[1]!)).toMatchObject({
      promptTokens: 1, completionTokens: 1, multiplier: 1, estimated: true, debitedTokens: 2,
    });
  });

  it("preserves upstream estimated usage in billing metadata and the usage record", async () => {
    const { controller, billing, prisma } = makeController({
      async *streamChat(): AsyncIterable<UpstreamChunk> {
        yield { data: "[DONE]", done: true, usage: {
          promptTokens: 10, completionTokens: 5, cachedTokens: 0, totalTokens: 15, estimated: true,
        } };
      },
    });
    const reply = makeReply();
    await controller.playgroundChat({} as never, request, reply as never, body);
    expect(billing.computeBilling).toHaveBeenCalledWith(expect.objectContaining({ estimated: true }));
    expect(prisma.usageRecord.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ estimated: true }),
    }));
    const event = reply.raw.written.find((chunk) => chunk.startsWith("event: pijarai.billing\n"));
    expect(JSON.parse(event!.split("data: ")[1]!)).toMatchObject({ estimated: true, debitedTokens: 15 });
  });

  it.each(["settle", "usage update"])("does not emit billing or DONE when %s fails", async (failure) => {
    const { controller, billing, prisma } = makeController({
      async *streamChat(): AsyncIterable<UpstreamChunk> {
        yield { data: '{"choices":[{"delta":{"content":"ok"}}]}', done: false };
        yield { data: "[DONE]", done: true };
      },
    });
    if (failure === "settle") billing.settle.mockRejectedValueOnce(new Error("settlement failed"));
    else prisma.usageRecord.update.mockRejectedValueOnce(new Error("usage update failed"));
    const reply = makeReply();
    await controller.playgroundChat({} as never, request, reply as never, body);
    expect(reply.raw.written.join("")).not.toMatch(/pijarai\.billing|\[DONE\]/);
    expect(reply.ended).toBe(true);
  });

  it.each([false, true])("does not emit billing on upstream failure (partial=%s)", async (partial) => {
    const { controller, billing } = makeController({
      async *streamChat(): AsyncIterable<UpstreamChunk> {
        if (partial) yield { data: '{"choices":[{"delta":{"content":"partial"}}]}', done: false };
        throw new Error("upstream failed");
      },
    });
    const reply = makeReply();
    await controller.playgroundChat({} as never, request, reply as never, body);
    expect(reply.raw.written.join("")).not.toMatch(/pijarai\.billing|\[DONE\]/);
    if (partial) expect(billing.settle).toHaveBeenCalled();
    else expect(billing.settle).not.toHaveBeenCalled();
  });

  it("keeps public OpenAI streaming output unchanged without a billing event", async () => {
    const delta = '{"choices":[{"delta":{"content":"ok"}}]}';
    const { controller } = makeController({
      async *streamChat(): AsyncIterable<UpstreamChunk> {
        yield { data: delta, done: false };
        yield { data: "[DONE]", done: true };
      },
    });
    const reply = makeReply();
    await controller.chatCompletions(request, reply as never, { model: "m", messages: [], stream: true });
    expect(reply.raw.written).toEqual([`data: ${delta}\n\n`, "data: [DONE]\n\n"]);
    expect(reply.ended).toBe(true);
  });

  it("forwards the reserved default output limit to the upstream", async () => {
    const forwarded: unknown[] = [];
    const { controller } = makeController({
      async *streamChat(options?: unknown): AsyncIterable<UpstreamChunk> {
        forwarded.push(options);
        yield { data: "[DONE]", done: true };
      },
    });
    await controller.chatCompletions(request, makeReply() as never, { model: "m", messages: [], stream: true });
    expect(forwarded[0]).toMatchObject({ request: { max_tokens: Number(process.env.DEFAULT_MAX_OUTPUT_TOKENS ?? 1024) } });
  });

  it("sends a JSON 502 and does NOT hijack when the upstream fails before any chunk", async () => {
    // An async generator that throws on the first read (upstream 404/403/502).
    const upstream = {
      // eslint-disable-next-line require-yield
      async *streamChat() {
        throw new Error("9Router chat failed (404): no active credentials");
      },
    };
    const { controller, billing, prisma } = makeController(upstream);
    const reply = makeReply();

    await (controller as unknown as {
      streamResponse: (...a: unknown[]) => Promise<void>;
    }).streamResponse(reply, auth, model, body, "req_1", Date.now());

    expect(reply.hijacked).toBe(false);
    expect(reply.statusCode).toBe(502);
    const errorBody = (reply.body as { error: { type: string; message: string; request_id: string } }).error;
    expect(errorBody.type).toBe("upstream_error");
    // M1: the raw upstream text must not be echoed to the client.
    expect(errorBody.message).not.toContain("9Router");
    expect(errorBody.message).not.toContain("no active credentials");
    expect(errorBody.request_id).toBe("req_1");
    expect(billing.release).toHaveBeenCalledWith("req_1");
    expect(prisma.usageRecord.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { requestId: "req_1" }, data: expect.objectContaining({ status: "FAILED" }) }),
    );
  });

  it("records the actually-debited tokens on the usage row (clamped settle)", async () => {
    const upstream = {
      async *streamChat(): AsyncIterable<UpstreamChunk> {
        yield { data: '{"choices":[{"delta":{"content":"ok"}}]}', done: false };
        yield { data: "[DONE]", done: true };
      },
    };
    const { controller, billing, prisma, metrics } = makeController(upstream);
    // Simulate a clamp: the computed amount exceeds what the vault could cover.
    billing.computeBilling.mockReturnValue({
      promptTokens: 1000,
      completionTokens: 1000,
      cachedTokens: 0,
      estimated: false,
      billedTokens: 2000,
    } as never);
    billing.settle.mockResolvedValue({ settled: true, balanceAfter: 0n, debitedTokens: 500 });
    const reply = makeReply();

    await (controller as unknown as {
      streamResponse: (...a: unknown[]) => Promise<void>;
    }).streamResponse(reply, auth, model, body, "req_3", Date.now());

    expect(prisma.usageRecord.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { requestId: "req_3" },
        data: expect.objectContaining({ billedTokens: 500n }),
      }),
    );
    expect(metrics.recordBilled).toHaveBeenCalledWith(TokenTier.REGULAR, true, 500);
  });

  it("hijacks and writes SSE when the upstream yields chunks", async () => {
    const upstream = {
      async *streamChat(): AsyncIterable<UpstreamChunk> {
        yield { data: '{"choices":[{"delta":{"content":"ok"}}]}', done: false };
        yield { data: "[DONE]", done: true };
      },
    };
    const { controller, billing } = makeController(upstream);
    const reply = makeReply();

    await (controller as unknown as {
      streamResponse: (...a: unknown[]) => Promise<void>;
    }).streamResponse(reply, auth, model, body, "req_2", Date.now());

    expect(reply.hijacked).toBe(true);
    expect(reply.raw.statusCode).toBe(200);
    expect(reply.raw.headers?.["content-type"]).toBe("text/event-stream");
    expect(reply.raw.written.join("")).toContain('data: {"choices"');
    expect(reply.raw.written.join("")).toContain("data: [DONE]");
    expect(reply.ended).toBe(true);
    expect(billing.settle).toHaveBeenCalled();
  });
});
