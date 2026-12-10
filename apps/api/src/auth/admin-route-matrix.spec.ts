import { RequestMethod } from "@nestjs/common";
import { METHOD_METADATA, PATH_METADATA } from "@nestjs/common/constants";
import { CustomerRole } from "@pijarai/types";
import { IS_PUBLIC_KEY, PERMISSION_KEY, ROLES_KEY } from "./auth.guard";
import { AdminOverviewController } from "../admin/admin-overview.controller";
import { AdminFinanceController } from "../admin/admin-finance.controller";
import { AdminModelsController } from "../admin/admin-models.controller";
import {
  AdminPackagesController,
  AdminProvidersController,
  AdminReconciliationController,
  AdminSupportController,
} from "../admin/admin-extra.controller";
import {
  AdminAuditController,
  AdminCustomersController,
} from "../admin/admin-customers.controller";
import { AdminBackupController } from "../admin/admin-backup.controller";
import { AdminUpstreamQuotaController } from "../admin/admin-upstream-quota.controller";
import { AdminWalletController } from "../billing/wallet.controller";
import { AdminUsageController } from "../usage/usage.controller";
import { AdminInvoicesController } from "../payments/invoices.controller";
import { AdminTicketsController } from "../support/tickets.controller";

type Handler = (...args: never[]) => unknown;
type ControllerClass = new (...args: never[]) => unknown;

const controllers: ControllerClass[] = [
  AdminOverviewController,
  AdminFinanceController,
  AdminModelsController,
  AdminPackagesController,
  AdminProvidersController,
  AdminReconciliationController,
  AdminSupportController,
  AdminCustomersController,
  AdminAuditController,
  AdminBackupController,
  AdminUpstreamQuotaController,
  AdminWalletController,
  AdminUsageController,
  AdminInvoicesController,
  AdminTicketsController,
];

interface Route {
  controller: string;
  handler: string;
  method: RequestMethod;
  path: string;
  roles: CustomerRole[] | undefined;
  permissions: string[];
  isPublic: boolean;
}

function joinPath(base: string, path: string): string {
  return `/${[base, path].filter(Boolean).join("/")}`.replace(/\/+/g, "/");
}

function enumerate(controller: ControllerClass): Route[] {
  const classPath = (Reflect.getMetadata(PATH_METADATA, controller) as string | undefined) ?? "";
  const classRoles = Reflect.getMetadata(ROLES_KEY, controller) as CustomerRole[] | undefined;
  const classPublic = Reflect.getMetadata(IS_PUBLIC_KEY, controller) as boolean | undefined;
  const classPermissions = Reflect.getMetadata(PERMISSION_KEY, controller) as string | string[] | undefined;

  return Object.getOwnPropertyNames(controller.prototype)
    .filter((name) => name !== "constructor")
    .map((handler) => {
      const fn = (controller.prototype as Record<string, Handler | undefined>)[handler];
      if (typeof fn !== "function") return null;
      const method = Reflect.getMetadata(METHOD_METADATA, fn) as RequestMethod | undefined;
      if (method === undefined) return null;
      const path = (Reflect.getMetadata(PATH_METADATA, fn) as string | undefined) ?? "";
      const handlerPermissions = Reflect.getMetadata(PERMISSION_KEY, fn) as string | string[] | undefined;
      const flatten = (value: string | string[] | undefined) =>
        value === undefined ? [] : Array.isArray(value) ? value : [value];
      return {
        controller: controller.name,
        handler,
        method,
        path: joinPath(classPath, path),
        roles: (Reflect.getMetadata(ROLES_KEY, fn) as CustomerRole[] | undefined) ?? classRoles,
        permissions: [...flatten(classPermissions), ...flatten(handlerPermissions)],
        isPublic: (Reflect.getMetadata(IS_PUBLIC_KEY, fn) as boolean | undefined) ?? classPublic ?? false,
      };
    })
    .filter((route): route is Route => route !== null);
}

const routes = controllers.flatMap(enumerate);

describe("admin route matrix", () => {
  it("enumerates a non-trivial admin surface", () => {
    expect(routes.length).toBeGreaterThan(20);
  });

  it("exposes every admin route under the /admin prefix", () => {
    for (const route of routes) {
      expect(route.path.startsWith("/admin")).toBe(true);
    }
  });

  it("requires ADMIN on every admin route and never marks one public", () => {
    for (const route of routes) {
      expect(route.isPublic).toBe(false);
      expect(route.roles).toContain(CustomerRole.ADMIN);
    }
  });

  it("requires a staff permission on every admin route", () => {
    for (const route of routes) {
      expect(route.permissions.length).toBeGreaterThan(0);
    }
  });

  it("requires finance.mutate for money mutation routes", () => {
    const moneyRoutes = routes.filter((route) =>
      route.path.includes("/admin/finance/customers/") ||
      route.path.endsWith("/refund") ||
      route.path.endsWith("/adjust"),
    );
    expect(moneyRoutes.length).toBeGreaterThan(0);
    for (const route of moneyRoutes) {
      expect(route.permissions).toContain("finance.mutate");
    }
  });

  it("covers read, mutation, export/download, backup, sync, finance, quota, and support classes", () => {
    const names = new Set(routes.map((route) => route.controller));
    for (const required of [
      "AdminOverviewController",
      "AdminFinanceController",
      "AdminModelsController",
      "AdminProvidersController",
      "AdminCustomersController",
      "AdminBackupController",
      "AdminUpstreamQuotaController",
      "AdminSupportController",
    ]) {
      expect(names.has(required)).toBe(true);
    }
    expect(routes.some((route) => route.method === RequestMethod.POST)).toBe(true);
    expect(routes.some((route) => route.method === RequestMethod.PATCH)).toBe(true);
    expect(routes.some((route) => route.method === RequestMethod.DELETE)).toBe(true);
    expect(routes.some((route) => route.method === RequestMethod.GET)).toBe(true);
  });
});
