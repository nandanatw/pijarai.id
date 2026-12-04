"use client";

import { useAuth } from "@/lib/auth-context";

export function TopNav() {
  const { user, logout } = useAuth();
  return (
    <nav className="topnav">
      <a href="/dashboard">Dashboard</a>
      <a href="/dashboard/keys">API Keys</a>
      <a href="/dashboard/wallet">Wallet</a>
      <a href="/dashboard/usage">Usage</a>
      <a href="/dashboard/invoices">Invoices</a>
      <a href="/dashboard/tickets">Support</a>
      <a href="/dashboard/playground">Playground</a>
      {user?.role === "ADMIN" && <a href="/admin">Admin</a>}
      {user ? (
        <button className="linklike" onClick={logout}>
          Keluar ({user.email})
        </button>
      ) : (
        <a href="/login">Masuk</a>
      )}
    </nav>
  );
}
