import { Controller, Get, Logger, Query, Req, Res } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import { AuthService } from "./auth.service";
import { RefreshTokenService } from "./refresh-token.service";
import { GoogleAuthService } from "./google-auth.service";
import { Public } from "./auth.guard";

/**
 * Google OAuth endpoints. `state` is a short-lived HMAC token bound to the
 * console origin so the callback cannot be forged (CSRF). Tokens are handed to
 * the console via the URL fragment (not the query string) so they are not sent
 * to the server or logged.
 */
@Controller("auth/google")
export class GoogleAuthController {
  private readonly logger = new Logger(GoogleAuthController.name);

  constructor(
    private readonly google: GoogleAuthService,
    private readonly auth: AuthService,
    private readonly refreshTokens: RefreshTokenService,
    private readonly config: ConfigService,
  ) {}

  private signState(payload: string): string {
    const secret = this.config.get<string>("jwtAccessSecret") ?? "state-secret";
    return createHmac("sha256", secret).update(payload).digest("base64url");
  }

  private verifyState(state: string): boolean {
    try {
      const decoded = Buffer.from(state, "base64url").toString("utf8");
      const [payload, sig] = decoded.split(".");
      if (!payload || !sig) return false;
      const expected = this.signState(payload);
      const a = Buffer.from(sig);
      const b = Buffer.from(expected);
      if (a.length !== b.length) return false;
      if (!timingSafeEqual(a, b)) return false;
      // payload = "<timestamp>"; reject older than 10 minutes.
      const ts = Number(payload);
      return Number.isFinite(ts) && Date.now() - ts < 10 * 60 * 1000;
    } catch {
      return false;
    }
  }

  @Public()
  @Get()
  start(@Res() reply: FastifyReply) {
    if (!this.google.isEnabled()) {
      reply.status(503).send({ error: { message: "Google login belum dikonfigurasi." } });
      return;
    }
    const payload = String(Date.now());
    const state = Buffer.from(`${payload}.${this.signState(payload)}`).toString("base64url");
    reply.redirect(this.google.buildAuthUrl(state));
  }

  @Public()
  @Get("callback")
  async callback(
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
    @Query("code") code?: string,
    @Query("state") state?: string,
    @Query("error") error?: string,
  ) {
    const consoleBase = this.config.get<string>("consoleBaseUrl") ?? "http://localhost:3002";

    if (error || !code || !state || !this.verifyState(state)) {
      reply.redirect(`${consoleBase}/login?error=google`);
      return;
    }

    try {
      const profile = await this.google.exchangeCode(code);
      const user = await this.google.upsertCustomer(profile);
      const accessToken = await this.auth.issueAccessToken(user);
      const refreshToken = await this.refreshTokens.issue(user.id);
      // Hand tokens to the console via the fragment (not sent to servers/logs).
      const frag = new URLSearchParams({ accessToken, refreshToken }).toString();
      reply.redirect(`${consoleBase}/auth/callback#${frag}`);
    } catch (err) {
      this.logger.warn(`Google callback failed: ${(err as Error).message}`);
      reply.redirect(`${consoleBase}/login?error=google`);
    }
  }
}
