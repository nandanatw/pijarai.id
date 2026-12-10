import { Controller, Get, Param, NotFoundException } from "@nestjs/common";
import { CustomerRole, StaffPermission, type AuthUser } from "@pijarai/types";
import { PrismaService } from "../prisma";
import { CurrentUser, RequirePermission, Roles } from "../auth/auth.guard";

/**
 * Invoices are the paid deposits, presented as a customer-facing document.
 * There is no separate invoice table — the Deposit row is the source of truth.
 */
@Controller("me/invoices")
export class InvoicesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    const deposits = await this.prisma.deposit.findMany({
      where: { customerId: user.id },
      orderBy: { createdAt: "desc" },
      include: { package: true },
    });
    return deposits.map((d) => ({
      id: d.id,
      number: `INV-${d.createdAt.toISOString().slice(0, 10).replace(/-/g, "")}-${d.id.slice(-6)}`,
      providerRef: d.providerRef,
      label: d.package?.label ?? `${d.tier} top-up`,
      tier: d.tier,
      tokens: Number(d.tokens),
      priceIdr: d.priceIdr,
      status: d.status,
      createdAt: d.createdAt.toISOString(),
      paidAt: d.paidAt?.toISOString() ?? null,
    }));
  }

  @Get(":id")
  async detail(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    const d = await this.prisma.deposit.findFirst({
      where: { id, customerId: user.id },
      include: { package: true },
    });
    if (!d) throw new NotFoundException("Invoice tidak ditemukan");
    return {
      id: d.id,
      number: `INV-${d.createdAt.toISOString().slice(0, 10).replace(/-/g, "")}-${d.id.slice(-6)}`,
      provider: d.provider,
      providerRef: d.providerRef,
      label: d.package?.label ?? `${d.tier} top-up`,
      tier: d.tier,
      tokens: Number(d.tokens),
      priceIdr: d.priceIdr,
      status: d.status,
      qrString: d.qrString,
      createdAt: d.createdAt.toISOString(),
      expiresAt: d.expiresAt?.toISOString() ?? null,
      paidAt: d.paidAt?.toISOString() ?? null,
    };
  }
}

@Controller("admin/finance/invoices")
@Roles(CustomerRole.ADMIN)
@RequirePermission(StaffPermission.FINANCE_READ)
export class AdminInvoicesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list() {
    const deposits = await this.prisma.deposit.findMany({
      orderBy: { createdAt: "desc" },
      take: 200,
      include: { customer: true, package: true },
    });
    return deposits.map((d) => ({
      id: d.id,
      customer: { id: d.customer.id, email: d.customer.email },
      label: d.package?.label ?? `${d.tier} top-up`,
      tier: d.tier,
      tokens: Number(d.tokens),
      priceIdr: d.priceIdr,
      status: d.status,
      createdAt: d.createdAt.toISOString(),
      paidAt: d.paidAt?.toISOString() ?? null,
    }));
  }
}
