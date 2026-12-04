import Fastify, { type FastifyInstance } from "fastify";

/**
 * Verifies the raw-body capture pattern used in main.ts works with the installed
 * Fastify version: remove the default JSON parser, re-add one that stashes the
 * exact bytes, and confirm the handler sees the original string.
 */
describe("raw body capture", () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = Fastify();
    app.removeContentTypeParser("application/json");
    app.addContentTypeParser("application/json", { parseAs: "string" }, (request, body, done) => {
      (request as unknown as { rawBody?: string }).rawBody = body as string;
      try {
        done(null, JSON.parse(body as string));
      } catch (error) {
        done(error as Error, undefined);
      }
    });
    app.post("/hook", async (request) => ({
      raw: (request as unknown as { rawBody?: string }).rawBody,
      parsed: request.body,
    }));
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it("preserves the exact bytes and still parses JSON", async () => {
    const payload = '{"event":"payment_status","amount":150000}';
    const res = await app.inject({
      method: "POST",
      url: "/hook",
      headers: { "content-type": "application/json" },
      payload,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.raw).toBe(payload);
    expect(body.parsed).toEqual({ event: "payment_status", amount: 150000 });
  });
});
