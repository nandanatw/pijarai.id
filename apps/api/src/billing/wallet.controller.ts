import { Controller, Get, Param } from "@nestjs/common";
import { CustomerRole, StaffPermission, type AuthUser } from "@pijarai/types";
import { BillingService } from "./billing.service";
import { CurrentUser, RequirePermission, Roles } from "../auth/auth.guard";

@Controller("me/wallet")
export class WalletController {
  constructor(private readonly billing: BillingService) {}

  @Get()
  async wallet(@CurrentUser() user: AuthUser) {
    const balances = await this.billing.getBalances(user.id);
    return { balances };
  }
}

@Controller("admin/customers")
@Roles(CustomerRole.ADMIN)
@RequirePermission(StaffPermission.CUSTOMERS_MANAGE)
export class AdminWalletController {
  constructor(private readonly billing: BillingService) {}

  @Get(":id/wallet")
  async wallet(@Param("id") id: string) {
    return { balances: await this.billing.getBalances(id) };
  }
}
