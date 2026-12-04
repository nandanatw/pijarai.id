import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PijarAI Docs",
  description: "Dokumentasi PijarAI API — Satu API, Banyak Kemungkinan.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body>
        <header className="topbar">
          <a className="brand" href="/">
            <span className="brand-mark">P</span>
            <span className="brand-name">PijarAI Docs</span>
          </a>
          <nav className="topnav">
            <a href="/quickstart">Quickstart</a>
            <a href="/models">Models</a>
            <a href="/keys">API Keys</a>
            <a href="/billing">Billing</a>
          </nav>
        </header>
        <main className="container">{children}</main>
        <footer className="footer">PijarAI Docs — Satu API, Banyak Kemungkinan.</footer>
      </body>
    </html>
  );
}
