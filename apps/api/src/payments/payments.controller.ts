import { Body, Controller, Get, Headers, Post, Req } from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import type { AuthUser } from "@pijarai/types";
import { CurrentUser, Public } from "../auth/auth.guard";
import { DepositsService } from "./deposits.service";

@Controller("me")
export class WalletPackagesController {
  constructor(private readonly depositsService: DepositsService) {}

  @Get("packages")
  packages() {
    return this.depositsService.listPackages();
  }

  @Get("deposits")
  listDeposits(@CurrentUser() user: AuthUser) {
    return this.depositsService.listDeposits(user.id);
  }

  @Post("deposits")
  createDeposit(@CurrentUser() user: AuthUser, @Body() body: { packageId: string }) {
    return this.depositsService.createDeposit(user.id, body.packageId);
  }
}

@Controller("webhooks/payment")
export class PaymentWebhookController {
  constructor(private readonly depositsService: DepositsService) {}

  @Public()
  @Post("tripay")
  async tripay(
    @Req() request: FastifyRequest,
    @Headers("x-callback-signature") signature: string,
  ) {
    // `rawBody` is captured by the JSON content-type parser (see main.ts) and is
    // the exact bytes the provider signed. Fall back to a re-serialization only
    // if it is somehow absent.
    const rawBody =
      (request as unknown as { rawBody?: string }).rawBody ??
      (typeof request.body === "string" ? request.body : JSON.stringify(request.body ?? {}));
    return this.depositsService.handleWebhook(rawBody, signature ?? "");
  }
}
