# Plan: Skills + UI/UX Foundation untuk PijarAI

## Goal
Menyiapkan (1) toolset skill agent yang membuat desain/coding/bug bisa dimaintain akurat, dan
(2) fondasi UI/UX baru untuk console + landing, tanpa mengorbankan jalur-kritis billing.

## Keputusan terkunci
- **Fondasi UI**: Tailwind CSS v4 + shadcn/ui (komponen ter-copy ke repo, mudah dibaca agent).
- **Cakupan**: console penuh (auth + dashboard customer + admin) **dan** landing baru. Docs: hanya samakan token warna (ikuti fase terpisah).
- **Pemasangan skill**: project-scoped `.kilo/skills/` + `AGENTS.md` + skill proyek `pijarai-conventions` (ikut Git).
- **Arah visual**: developer-tool premium, **dark-first** (nuansa Vercel/Linear/Resend), aksen tajam, micro-interaction halus.
- **Tema**: **dark-only** (mode terang fase terpisah).
- **Command palette (⌘K)**: dibangun sejak awal di AppShell (bagian dari nuansa developer-tool).
- **Bahasa**: **ID saja** untuk teks UI, tetapi semua string disalurkan lewat satu modul i18n (`t()`), agar EN bisa ditambah tanpa refactor.

## Batasan & prinsip
- **Jangan sentuh logika billing/gateway.** UI hanya memakai kontrak API yang ada.
- Invariant yang wajib dipertahankan (dari audit): katalog model dari **WeizeRouter** (bukan 9Router), `upstreamModelId = weizerouter-<tier>/<id>`, saldo tak boleh negatif, idempotency billing, CORS SSE header.
- Migrasi **incremental** (per-halaman), bukan big-bang; konsol tetap bisa build & deploy di setiap langkah.
- Semua skill eksternal di-**vetting** sebelum dipasang (skill bisa menulis izin shell/edit & hook).

## Deliverable

### A. Skill set (curated, masukkan ke `.kilo/skills/<nama>/SKILL.md`)
Kategori **bug/kebenaran** (prioritas — jalur uang):
- `systematic-debugging` (obra) — 4 fase root-cause.
- `verification-before-completion` (obra) — cegah "selesai palsu".
- `find-bugs` (Sentry), `static-analysis` (Trail of Bits: CodeQL/Semgrep).
- `webapp-testing` (Anthropic, Playwright) — E2E console.
- `gh-fix-ci` (OpenAI) — perbaiki CI dari log.

Kategori **coding/quality**:
- `agent-skills` (Addy Osmani), `react-best-practices` (Vercel), `test-driven-development` (obra), `code-review` (Sentry).

Kategori **desain/UI** (aktif setelah fondasi Tailwind/shadcn ada):
- `frontend-design` (Anthropic), `impeccable` (Paul Bakaus) **atau** `taste-skill`, `emil-design-engineering` (Emil Kowalski), `web-design-guidelines` (Vercel), `ui-ux-pro-max`, `interface-review` (Jakub Krehel), `shadcn` (shadcn).

Meta: `find-skills` (Vercel).

Langkah: ambil tiap `SKILL.md` via `npx skills add <owner/repo@skill>` (atau salin manual), **review isi** (izin shell, hook, kode pre-read), baru commit ke `.kilo/skills/`.

### B. Aturan proyek (ikut Git)
- `AGENTS.md` di root: ringkas repo, perintah (`pnpm lint|typecheck|test|build`, `pnpm db:*`, `bash scripts/deploy.sh`), larangan (jangan ubah billing tanpa tes, jangan commit `.env`, jangan seed model), dan pointer ke skill proyek.
- `.kilo/skills/pijarai-conventions/SKILL.md`: memuat invariant repo — sumber katalog WeizeRouter, format `upstreamModelId`, aturan saldo/idempotency, header CORS SSE, konvensi Tailwind/shadcn, dan daftar perintah validasi.

### C. Design system (fondasi)
- Tailwind v4 di `apps/console` (dan `apps/docs` untuk token).
- `shadcn/ui` init + komponen dasar (button, input, dialog, table, tabs, toast, dropdown, badge, card, command).
- **Design token dark-only** di `globals.css` (`@theme`): palet, tipografi, spacing, radius, elevation, motion. Semua halaman baru memakai token ini (bukan hex langsung).
- **AppShell**: sidebar + topbar + **command palette (⌘K)**. Halaman auth pakai layout tersendiri (tanpa sidebar).
- **Modul i18n**: `src/lib/i18n.ts` dengan kamus ID dan fungsi `t(key)`; bahasa default ID, siap menampung `en` tanpa mengubah pemanggil. Semua teks UI baru wajib lewat `t()`.

### D. Migrasi halaman (incremental)
Urutan: AppShell + token + i18n + ⌘K → auth → customer dashboard → admin → landing.
Tiap halaman: ganti markup ke komponen shadcn/Tailwind, ganti teks literal ke `t()`, pertahankan data-fetch (`api.*`), jangan ubah endpoint.

## Task list (untuk agent implementasi)
1. **Vetting & pasang skill**: review isi tiap SKILL.md terpilih, lalu tulis ke `.kilo/skills/`. Commit.
2. **Tulis `AGENTS.md`** + `.kilo/skills/pijarai-conventions/SKILL.md`.
3. **Setup Tailwind v4 + shadcn/ui** di `apps/console`; jangan hapus `globals.css` sebelum token baru siap.
4. **Token dark-only** + komponen dasar shadcn + **modul i18n (`t()`)**; buat `AppShell` dengan **command palette ⌘K** (navigasi halaman, ganti model, aksi cepat).
5. Migrasi **auth** (login, verify-email, forgot-password, reset-password) ke shadcn + layout minimal; teks via `t()`.
6. Migrasi **dashboard customer** (overview, keys, wallet, usage, invoices, tickets, **playground** — pertahankan fitur chat & CORS); teks via `t()`.
7. Migrasi **admin** (overview, customers, finance, models, providers, reconciliation, support, backups, audit); teks via `t()`.
8. Bangun **landing baru** (`apps/console/src/app/page.tsx` → marketing dark-first) memakai skill desain; teks via `t()`.
9. Samakan **token warna docs** (`apps/docs`) — opsional, minimal.
10. **Validasi** (lihat bawah), lalu perbarui README seperlunya.

## Risiko & mitigasi
- **Regresi UI fungsional** (playground, tabel admin, form): E2E Playwright untuk alur kritis (login, chat, kredit vault, sync model).
- **Skill eksternal berisiko**: hanya pasang setelah review; simpan daftar izin yang diminta tiap skill.
- **Build console pecah di tengah migrasi**: migrasi per-halaman; `pnpm --filter @pijarai/console build` harus hijau tiap langkah.
- **`shadcn` butuh komponen client**: jaga `"use client"` agar data-fetch tetap jalan.
- **Tailwind v4 vs Next 14**: verifikasi kompatibilitas build di Docker (musl) sebelum lanjut banyak halaman.

## Validation
- `pnpm lint && pnpm typecheck && pnpm test` hijau.
- `pnpm --filter @pijarai/console build` hijau (Next.js typecheck).
- Build Docker `console` sukses di VPS.
- E2E (Playwright): login, playground stream (reasoning + teks), admin kredit vault, admin sync model → 57 model.
- Smoke: `curl https://api.pijarai.id/health/ready` = `{"ok":true}`; `/v1/models` = 57.
- Verifikasi manual: console tampil dark-first konsisten, tanpa layar kosong (balasan kosong diberi pesan).

## Out of scope (fase terpisah)
- Redesain penuh `apps/docs`.
- Perubahan backend/billing/gateway.
- Deploy otomatis aktivasi (butuh secret GitHub; sudah didokumentasikan terpisah).
- Model `cx/*` & `claude-*` yang kosong/403 (nonaktifkan di Admin → Models, bukan bagian UI/UX).
- **Mode terang** dan **bahasa Inggris** (struktur i18n disiapkan, konten EN menyusul).

## Keputusan terakhir
- i18n: ID saja, via modul `t()` siap-EN.
- ⌘K command palette: dibangun sejak awal.
- Mode terang & EN: fase terpisah.
