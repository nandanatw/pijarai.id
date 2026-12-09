"use client";

import { RequireAdmin } from "@/components/require-admin";
import { usePathname } from "next/navigation";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <RequireAdmin key={pathname}>
      {children}
    </RequireAdmin>
  );
}
