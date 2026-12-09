import { GatewayService } from "./gateway.service";
import { ESTIMATION_BUFFER_TOKENS } from "@pijarai/upstream";
import { BadRequestException, InternalServerErrorException, NotFoundException } from "@nestjs/common";

describe("GatewayService estimates", () => {
  const service = new GatewayService({} as never, {} as never, {} as never);

  it.each([2, 0, -1, "1", null])("rejects unreserved multiple completions n=%p", (n) => {
    expect(() => service.estimateHoldTokens({ model: "x", messages: [], n } as never, 1, 1024))
      .toThrow(BadRequestException);
  });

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

  describe.each(["max_tokens", "max_completion_tokens", "max_output_tokens"])("%s validation", (field) => {
    it.each([0, -1, 1.5, NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1, "50", null, undefined, true, {}, []])(
      "rejects invalid provided limit %p even alongside a valid alias",
      (value) => {
        const body = { model: "x", messages: [], max_tokens: 50, [field]: value };
        expect(() => service.estimateHoldTokens(body as never, 1, 1024)).toThrow(BadRequestException);
      },
    );

    it("uses a valid positive integer limit without changing the body", () => {
      const body = Object.freeze({ model: "x", messages: [], [field]: 51 });
      const result = service.estimateHoldTokens(body as never, 1.5, 1024);
      expect(result.outputEstimate).toBe(51);
      expect(result.tokens).toBe(Math.ceil((result.inputEstimate + 51) * 1.5));
    });
  });

  it.each([[50, 100, 75], [100, 50, 75], [50, 75, 100]])(
    "reserves the conservative maximum across output aliases (%i, %i, %i)",
    (max_tokens, max_completion_tokens, max_output_tokens) => {
      const body = { model: "x", messages: [], max_tokens, max_completion_tokens, max_output_tokens };
      expect(service.estimateHoldTokens(body as never, 1, 1024).outputEstimate).toBe(100);
    },
  );

  it.each([0, -1, NaN, Infinity, -Infinity, "1", null, undefined])(
    "rejects invalid multiplier %p",
    (multiplier) => {
      expect(() => service.estimateHoldTokens({ model: "x", messages: [] }, multiplier as never, 1024))
        .toThrow(InternalServerErrorException);
    },
  );

  it.each([0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, "1024", null, undefined])(
    "rejects invalid fallback output cap %p",
    (defaultMaxOutput) => {
      expect(() => service.estimateHoldTokens({ model: "x", messages: [] }, 1, defaultMaxOutput as never))
        .toThrow(InternalServerErrorException);
    },
  );

  it("does not use the fallback cap when an explicit valid limit is present", () => {
    expect(service.estimateHoldTokens({ model: "x", messages: [], max_tokens: 50 }, 1, NaN).outputEstimate)
      .toBe(50);
  });

  it("rejects an unsafe token sum even when a fractional multiplier would reduce it", () => {
    expect(() => service.estimateHoldTokens({ model: "x", messages: [], max_tokens: Number.MAX_SAFE_INTEGER }, 0.5, 1024))
      .toThrow(BadRequestException);
  });

  it.each([Number.MAX_SAFE_INTEGER, Number.MAX_VALUE])("rejects unsafe multiplied hold with multiplier %p", (multiplier) => {
    expect(() => service.estimateHoldTokens({ model: "x", messages: [], max_tokens: 1 }, multiplier, 1024))
      .toThrow(BadRequestException);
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
