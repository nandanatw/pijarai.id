import { TokenTier } from "@pijarai/types";
import { GatewayService, UpstreamQuotaExhaustedError } from "./gateway.service";

/**
 * The gateway must fail fast when a tier is flagged exhausted, and must flag the
 * tier when the upstream signals insufficient balance (HTTP 402).
 */
describe("GatewayService quota enforcement", () => {
  function make(quota: {
    isExhausted?: boolean;
    markExhausted?: jest.Mock;
  }) {
    const quotaService = {
      isExhausted: jest.fn(async () => quota.isExhausted ?? false),
      markExhausted: quota.markExhausted ?? jest.fn(async () => undefined),
    };
    const service = new GatewayService({} as never, {} as never, quotaService as never);
    return { service, quotaService };
  }

  it("assertTierAvailable throws when the tier is exhausted", async () => {
    const { service } = make({ isExhausted: true });
    await expect(service.assertTierAvailable(TokenTier.REGULAR)).rejects.toBeInstanceOf(
      UpstreamQuotaExhaustedError,
    );
  });

  it("assertTierAvailable passes when the tier is available", async () => {
    const { service } = make({ isExhausted: false });
    await expect(service.assertTierAvailable(TokenTier.PREMIUM)).resolves.toBeUndefined();
  });

  it("handleUpstreamError flags exhaustion on HTTP 402 and rethrows typed", async () => {
    const markExhausted = jest.fn(async () => undefined);
    const { service } = make({ markExhausted });
    await expect(
      service.handleUpstreamError({ status: 402 }, TokenTier.PREMIUM),
    ).rejects.toBeInstanceOf(UpstreamQuotaExhaustedError);
    expect(markExhausted).toHaveBeenCalledWith(TokenTier.PREMIUM, expect.stringContaining("402"));
  });

  it("handleUpstreamError passes non-402 errors through unchanged", async () => {
    const markExhausted = jest.fn(async () => undefined);
    const { service } = make({ markExhausted });
    const original = Object.assign(new Error("boom"), { status: 500 });
    await expect(service.handleUpstreamError(original, TokenTier.REGULAR)).rejects.toBe(original);
    expect(markExhausted).not.toHaveBeenCalled();
  });
});
