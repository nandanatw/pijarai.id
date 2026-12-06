"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, LogOut, Sparkles } from "lucide-react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { CUSTOMER_NAV, navLabel } from "@/lib/nav";
import { t } from "@/lib/i18n";

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isAdmin: boolean;
  onLogout: () => void;
}

/**
 * ⌘K command palette: navigation for the current role plus a few quick
 * actions. Client-side only — no new API calls.
 */
export function CommandPalette({ open, onOpenChange, isAdmin, onLogout }: CommandPaletteProps) {
  const router = useRouter();

  const run = (fn: () => void) => {
    onOpenChange(false);
    fn();
  };

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput placeholder={t("shell.search")} />
      <CommandList>
        <CommandEmpty>{t("common.empty")}</CommandEmpty>
        <CommandGroup heading={t("shell.command.navigation")}>
          {CUSTOMER_NAV.map((item) => (
            <CommandItem
              key={item.href}
              value={`${navLabel(item)} ${item.href}`}
              onSelect={() => run(() => router.push(item.href))}
            >
              <item.icon className="size-4 text-muted-foreground" />
              <span>{navLabel(item)}</span>
            </CommandItem>
          ))}
          {isAdmin && (
            <CommandItem
              value={`${t("nav.admin")} /admin`}
              onSelect={() => run(() => router.push("/admin"))}
            >
              <Sparkles className="size-4 text-muted-foreground" />
              <span>{t("nav.admin")}</span>
            </CommandItem>
          )}
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading={t("shell.command.actions")}>
          <CommandItem
            value={t("shell.command.newChat")}
            onSelect={() => run(() => router.push("/dashboard/playground"))}
          >
            <Sparkles className="size-4 text-muted-foreground" />
            <span>{t("shell.command.newChat")}</span>
          </CommandItem>
          <CommandItem
            value={t("shell.command.openDocs")}
            onSelect={() =>
              run(() => window.open(process.env.NEXT_PUBLIC_DOCS_URL ?? "https://docs.pijarai.id", "_blank"))
            }
          >
            <BookOpen className="size-4 text-muted-foreground" />
            <span>{t("shell.command.openDocs")}</span>
          </CommandItem>
          <CommandItem value={t("shell.command.logout")} onSelect={() => run(onLogout)}>
            <LogOut className="size-4 text-muted-foreground" />
            <span>{t("shell.command.logout")}</span>
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}

/** Registers the global ⌘K / Ctrl+K shortcut. */
export function useCommandShortcut(onToggle: () => void) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onToggle();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onToggle]);
}
