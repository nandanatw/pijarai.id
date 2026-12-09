import { APP_GUARD } from "@nestjs/core";
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import { HealthCheckService } from "@nestjs/terminus";
import { Test } from "@nestjs/testing";
import { JwtAuthGuard } from "../auth/auth.guard";
import { AuthService } from "../auth/auth.service";
import { PrismaService } from "../prisma";
import { HealthController } from "./health.controller";

describe("HealthController with global authentication", () => {
  let app: NestFastifyApplication;
  const verifyAccessToken = jest.fn();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        { provide: StaffService, useValue: {} },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: AuthService, useValue: { verifyAccessToken } },
        { provide: HealthCheckService, useValue: {} },
        { provide: PrismaService, useValue: {} },
      ],
    }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it("allows unauthenticated liveness checks", async () => {
    const response = await app.inject({ method: "GET", url: "/health/live" });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ok: true });
    expect(verifyAccessToken).not.toHaveBeenCalled();
  });

  it("keeps database health checks protected", async () => {
    const response = await app.inject({ method: "GET", url: "/health" });
    expect(response.statusCode).toBe(401);
  });
});
import { StaffService } from '../auth/staff.service';
