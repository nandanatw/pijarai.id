import type { ComponentType } from "react";
import {
  Archive,
  Boxes,
  CreditCard,
  FileText,
  Gauge,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  Plug,
  Scale,
  ScrollText,
  ShieldCheck,
  Sparkles,
  UserCircle,
  Users,
  Wallet,
} from "lucide-react";
import { t } from "@/lib/i18n";

export interface NavItem {
  href: string;
  labelKey: string;
  icon: ComponentType<{ className?: string }>;
}

/** Customer navigation, shared by the sidebar and the ⌘K palette. */
export const CUSTOMER_NAV: NavItem[] = [
  { href: "/dashboard", labelKey: "nav.dashboard", icon: LayoutDashboard },
  { href: "/dashboard/keys", labelKey: "nav.keys", icon: KeyRound },
  { href: "/dashboard/wallet", labelKey: "nav.wallet", icon: Wallet },
  { href: "/dashboard/usage", labelKey: "nav.usage", icon: Gauge },
  { href: "/dashboard/invoices", labelKey: "nav.invoices", icon: FileText },
  { href: "/dashboard/tickets", labelKey: "nav.support", icon: LifeBuoy },
  { href: "/dashboard/playground", labelKey: "nav.playground", icon: Sparkles },
  { href: "/dashboard/account", labelKey: "nav.account", icon: UserCircle },
];

/** Admin navigation. */
export const ADMIN_NAV: NavItem[] = [
  { href: "/admin", labelKey: "admin.nav.overview", icon: Gauge },
  { href: "/admin/customers", labelKey: "admin.nav.customers", icon: Users },
  { href: "/admin/finance", labelKey: "admin.nav.finance", icon: CreditCard },
  { href: "/admin/models", labelKey: "admin.nav.models", icon: Boxes },
  { href: "/admin/providers", labelKey: "admin.nav.providers", icon: Plug },
  { href: "/admin/upstream-quota", labelKey: "admin.nav.upstreamQuota", icon: Gauge },
  { href: "/admin/reconciliation", labelKey: "admin.nav.reconciliation", icon: Scale },
  { href: "/admin/support", labelKey: "admin.nav.support", icon: LifeBuoy },
  { href: "/admin/backups", labelKey: "admin.nav.backups", icon: Archive },
  { href: "/admin/audit", labelKey: "admin.nav.audit", icon: ScrollText },
  { href: "/admin/security", labelKey: "admin.nav.security", icon: ShieldCheck },
];

export function navLabel(item: NavItem): string {
  return t(item.labelKey);
}
