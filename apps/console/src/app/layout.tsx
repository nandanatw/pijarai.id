import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/lib/auth-context";
import { TopNav } from "@/components/top-nav";

export const metadata: Metadata = {
  title: "PijarAI Console",
  description: "Satu API, Banyak Kemungkinan. — PijarAI API Console",
  icons: { icon: "/favicon.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body>
        <AuthProvider>
          <header className="topbar">
            <a className="brand" href="/">
              <span className="brand-mark">P</span>
              <span className="brand-name">PijarAI</span>
            </a>
            <TopNav />
          </header>
          <main className="container">{children}</main>
          <footer className="footer">PijarAI Console — Satu API, Banyak Kemungkinan.</footer>
        </AuthProvider>
      </body>
    </html>
  );
}
