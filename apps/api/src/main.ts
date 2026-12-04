import "reflect-metadata";
import { ValidationPipe, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import helmet from "@fastify/helmet";
import cors from "@fastify/cors";
import { AppModule } from "./app.module";
import { AllExceptionsFilter } from "./common/all-exceptions.filter";

interface HttpConfig {
  corsOrigins: string[];
  trustProxy: boolean;
}

async function bootstrap(): Promise<void> {
  // Only trust proxy headers when we actually sit behind a trusted reverse proxy
  // (Caddy). Otherwise a client could spoof X-Forwarded-For and evade IP limits.
  // `trustProxy` is a constructor option in Fastify v4, not a runtime setter.
  const trustProxy = (process.env.TRUST_PROXY ?? "true") === "true";
  const adapter = new FastifyAdapter({ bodyLimit: 10 * 1024 * 1024, trustProxy });
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, adapter, {
    bufferLogs: true,
  });

  const config = app.get(ConfigService);
  const http = config.get<HttpConfig>("http") ?? { corsOrigins: [], trustProxy: true };

  const fastify = app.getHttpAdapter().getInstance();

  // Security headers. CSP is disabled here because this is a JSON API; the
  // console/docs (Next.js) set their own headers.
  await app.register(helmet, { contentSecurityPolicy: false });

  const allowAllOrigins = http.corsOrigins.length === 0;
  await app.register(cors, {
    origin: allowAllOrigins ? true : http.corsOrigins,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  });

  // Preserve the raw JSON body so HMAC webhook signatures are verified over the
  // exact bytes the provider signed, not a re-serialized object.
  fastify.removeContentTypeParser("application/json");
  fastify.addContentTypeParser(
    "application/json",
    { parseAs: "string" },
    (request, body, done) => {
      (request as unknown as { rawBody?: string }).rawBody = body as string;
      try {
        done(null, JSON.parse(body as string));
      } catch (error) {
        done(error as Error, undefined);
      }
    },
  );

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: false,
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableShutdownHooks();

  const port = Number(process.env.API_PORT ?? 3001);
  await app.listen(port, "0.0.0.0");

  const logger = new Logger("Bootstrap");
  logger.log(`PijarAI API listening on :${port} (driver=${process.env.UPSTREAM_DRIVER ?? "mock"})`);
}

void bootstrap();
