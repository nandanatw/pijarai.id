"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, Menu, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";
import { useAuth } from "@/lib/auth-context";
import { ADMIN_NAV, CUSTOMER_NAV, navLabel, type NavItem } from "@/lib/nav";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { CommandPalette, useCommandShortcut } from "@/components/command-palette";
import { BrandMark } from "@/components/brand-mark";

function NavLink({ item, active }: { item: NavItem; active: boolean }) {
  return (
    <Link
      href={item.href}
      className={cn(
        "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
        active
          ? "bg-sidebar-accent text-sidebar-accent-foreground"
          : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
      )}
    >
      <item.icon className="size-4 shrink-0" />
      <span className="truncate">{navLabel(item)}</span>
    </Link>
  );
}

function SidebarContent({ isAdmin, onNavigate }: { isAdmin: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();

  const isActive = (href: string) =>
    pathname === href || (href !== "/dashboard" && href !== "/admin" && pathname.startsWith(`${href}/`));

  return (
    <div className="flex h-full flex-col gap-4 p-4">
      <div onClick={onNavigate}>
        <BrandMark href={isAdmin ? "/admin" : "/dashboard"} />
      </div>

      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto">
        <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">
          {t(isAdmin ? "staff.workspace" : "brand.name")}
        </p>
        {(isAdmin ? ADMIN_NAV : CUSTOMER_NAV).map((item) => (
          <NavLink key={item.href} item={item} active={isActive(item.href)} />
        ))}

      </nav>
    </div>
  );
}

/** Shared app shell: sidebar + topbar + ⌘K command palette. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  return <WorkspaceShell isAdmin={false} user={user} logout={logout}>{children}</WorkspaceShell>;
}

export function AdminShell({ email, children }: { email: string; children: React.ReactNode }) {
  return <WorkspaceShell isAdmin user={{ email }} logout={api.staff.logout}>{children}</WorkspaceShell>;
}

function WorkspaceShell({ children, user, logout, isAdmin }: { children: React.ReactNode; user: { email: string } | null; logout: () => Promise<unknown>; isAdmin: boolean }) {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const togglePalette = useCallback(() => setPaletteOpen((v) => !v), []);
  useCommandShortcut(togglePalette);

  const [logoutError, setLogoutError] = useState(false);

  async function handleLogout() {
    try {
      await logout();
      window.location.replace(isAdmin ? "/staff/login" : "/login");
    } catch { setLogoutError(true); }
  }

  return (
    <div className="flex min-h-screen bg-background">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-border bg-sidebar lg:block">
        <SidebarContent isAdmin={isAdmin} />
      </aside>

      {/* Mobile sidebar */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/60"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden
          />
          <div className="absolute inset-y-0 left-0 w-72 border-r border-border bg-sidebar">
            <Button
              variant="ghost"
              size="icon"
              className="absolute right-2 top-3"
              onClick={() => setMobileNavOpen(false)}
              aria-label={t("common.close")}
            >
              <X className="size-4" />
            </Button>
            <SidebarContent isAdmin={isAdmin} onNavigate={() => setMobileNavOpen(false)} />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b border-border bg-background/80 px-4 backdrop-blur md:px-6">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={() => setMobileNavOpen(true)}
            aria-label={t("nav.menu")}
          >
            <Menu className="size-5" />
          </Button>

          <button
            type="button"
            onClick={togglePalette}
            className="flex h-9 flex-1 items-center gap-2 rounded-md border border-border bg-secondary/40 px-3 text-sm text-muted-foreground transition-colors hover:bg-secondary/70 md:max-w-sm"
          >
            <Search className="size-4" />
            <span className="truncate">{t("shell.searchShort")}</span>
            <kbd className="ml-auto hidden rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px] sm:inline-block">
              ⌘K
            </kbd>
          </button>

          <div className="ml-auto flex items-center gap-2">
            {user ? (
              <div className="flex items-center gap-2">
                {isAdmin ? <span className="hidden truncate text-sm sm:inline">{user.email}</span> : <Link
                  href="/dashboard/account"
                  className="hidden max-w-[180px] truncate text-sm text-muted-foreground hover:text-foreground sm:inline"
                  title={t("nav.account")}
                >
                  {user.email}
                </Link>}
                <Button variant="ghost" size="sm" onClick={handleLogout}>
                  <LogOut className="size-4" />
                  <span className="hidden sm:inline">{t("nav.logout")}</span>
                </Button>
              </div>
            ) : (
              <Button asChild size="sm">
                <Link href="/login">{t("nav.login")}</Link>
              </Button>
            )}
          </div>
        </header>

        {logoutError && <p role="alert">{t("staff.logoutError")}</p>}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-6 md:py-8">{children}</main>

        <footer className="border-t border-border px-4 py-4 text-center text-xs text-muted-foreground md:px-6">
          {t("shell.footer", { tagline: t("brand.tagline") })}
        </footer>
      </div>

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        isAdmin={isAdmin}
        onLogout={handleLogout}
      />
    </div>
  );
}
