import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import { Test } from "@nestjs/testing";
import { DepositsService } from "./deposits.service";
import { PaymentWebhookController } from "./payments.controller";

/**
 * Exercise Nest initialization as well as Fastify parsing so duplicate parser
 * registration and changes to the webhook's original payload are caught.
 */
describe("raw body capture", () => {
  let app: NestFastifyApplication;
  const handleWebhook = jest.fn(async (raw: string, signature: string) => ({
    raw,
    signature,
    parsed: JSON.parse(raw),
  }));

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [PaymentWebhookController],
      providers: [{ provide: DepositsService, useValue: { handleWebhook } }],
    }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
      { rawBody: true },
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it("preserves the exact bytes and still parses JSON", async () => {
    const payload = '{ "event": "payment_status", "amount": 150000 }\n';
    const res = await app.inject({
      method: "POST",
      url: "/webhooks/payment/tripay",
      headers: { "content-type": "application/json", "x-callback-signature": "test-signature" },
      payload,
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.raw).toBe(payload);
    expect(body.parsed).toEqual({ event: "payment_status", amount: 150000 });
    expect(handleWebhook).toHaveBeenCalledWith(payload, "test-signature");
  });

  it("rejects malformed JSON before invoking the webhook", async () => {
    handleWebhook.mockClear();
    const res = await app.inject({
      method: "POST",
      url: "/webhooks/payment/tripay",
      headers: { "content-type": "application/json" },
      payload: '{"event":',
    });
    expect(res.statusCode).toBe(400);
    expect(handleWebhook).not.toHaveBeenCalled();
  });
});
