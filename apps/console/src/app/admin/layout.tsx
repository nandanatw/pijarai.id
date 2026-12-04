"use client";

import { RequireAdmin } from "@/components/require-admin";

const LINKS = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/customers", label: "Customers" },
  { href: "/admin/finance", label: "Finance" },
  { href: "/admin/models", label: "Models" },
  { href: "/admin/providers", label: "Providers" },
  { href: "/admin/reconciliation", label: "Reconciliation" },
  { href: "/admin/support", label: "Support" },
  { href: "/admin/backups", label: "Backups" },
  { href: "/admin/audit", label: "Audit Log" },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireAdmin>
      <div className="admin-shell">
        <aside className="admin-side">
          <h3 style={{ margin: "0 0 12px" }}>Admin</h3>
          <nav style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {LINKS.map((l) => (
              <a key={l.href} href={l.href} className="admin-link">
                {l.label}
              </a>
            ))}
          </nav>
        </aside>
        <section className="admin-main">{children}</section>
      </div>
    </RequireAdmin>
  );
}
