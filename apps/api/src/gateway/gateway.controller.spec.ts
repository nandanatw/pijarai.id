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
      release: jest.fn(async () => undefined),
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
    const prisma = { usageRecord: { update: jest.fn(async () => ({})) } };
    const metrics = { observeRequest: jest.fn(), recordBilled: jest.fn() };
    const gateway = {
      estimateUsage: jest.fn(() => ({ promptTokens: 1, completionTokens: 1, cachedTokens: 0 })),
    };
    const controller = new GatewayController(
      prisma as never,
      gateway as never,
      billing as never,
      metrics as never,
      upstream as never,
    );
    return { controller, billing, prisma, metrics };
  }

  const model = { upstreamModelId: "weizerouter-regular/wz/x", tier: TokenTier.REGULAR, multiplier: 1 };
  const auth = { customer: { id: "c1" }, mirrorKey: "sk-mirror" };
  const body = { model: "m", messages: [{ role: "user", content: "hi" }] } as never;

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
