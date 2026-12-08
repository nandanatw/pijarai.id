import { GatewayService } from "./gateway.service";
import { ESTIMATION_BUFFER_TOKENS } from "@pijarai/upstream";
import { NotFoundException } from "@nestjs/common";

describe("GatewayService estimates", () => {
  const service = new GatewayService({} as never, {} as never, {} as never);

  it("includes the estimation buffer in the hold so it covers the fallback settle", () => {
    const body = { model: "mimo-7b", messages: [{ role: "user", content: "hi" }] };
    const { inputEstimate, outputEstimate, tokens } = service.estimateHoldTokens(body as never, 1, 1024);
    const input = Math.ceil(JSON.stringify(body).length / 4);
    expect(inputEstimate).toBe(input + ESTIMATION_BUFFER_TOKENS);
    expect(outputEstimate).toBe(1024);
    expect(tokens).toBe(inputEstimate + outputEstimate);
  });

  it("uses max_tokens as the output bound when provided", () => {
    const body = { model: "x", messages: [], max_tokens: 50 };
    const { outputEstimate, tokens } = service.estimateHoldTokens(body as never, 2, 1024);
    expect(outputEstimate).toBe(50);
    expect(tokens).toBe(
      (Math.ceil(JSON.stringify(body).length / 4) + ESTIMATION_BUFFER_TOKENS + 50) * 2,
    );
  });

  it("estimateUsage applies the buffer on the fallback path", () => {
    const body = { model: "x", messages: [{ role: "user", content: "hello world" }] };
    const usage = service.estimateUsage(body as never, "abcdefgh");
    expect(usage.promptTokens).toBe(Math.ceil(JSON.stringify(body).length / 4) + ESTIMATION_BUFFER_TOKENS);
    expect(usage.completionTokens).toBe(2);
  });

  describe("resolveModel", () => {
    function withModel(model: { enabled: boolean } | null) {
      const prisma = { model: { findUnique: jest.fn(async () => model) } };
      return new GatewayService(prisma as never, {} as never, {} as never);
    }

    it("returns 404 for an unknown model id", async () => {
      await expect(withModel(null).resolveModel("nope")).rejects.toBeInstanceOf(NotFoundException);
    });

    it("returns 404 for a disabled model", async () => {
      await expect(withModel({ enabled: false }).resolveModel("old")).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
