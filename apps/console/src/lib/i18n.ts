/**
 * Minimal i18n seam. Locale is ID-only for this phase, but every user-facing
 * string goes through `t(key)` so an `en` dictionary can be added later without
 * touching callers. Interpolate params with `{name}` placeholders.
 */
export type Locale = "id" | "en";

type Dict = Record<string, string>;

const id: Dict = {
  // ── Common ───────────────────────────────────────────────
  "common.loading": "Memuat…",
  "common.close": "Tutup",
  "common.delete": "Hapus",
  "common.copy": "Copy",
  "common.copied": "Tersalin!",
  "common.search": "Cari",
  "common.retry": "Coba lagi",
  "common.actions": "Aksi",
  "common.active": "aktif",
  "common.inactive": "nonaktif",
  "common.none": "—",
  "common.empty": "Belum ada data.",
  "common.prev": "← Sebelumnya",
  "common.next": "Berikutnya →",
  "common.pageOf": "Halaman {page} / {total}",
  "common.backToLogin": "Kembali ke halaman masuk",

  // ── Brand / shell ────────────────────────────────────────
  "brand.name": "PijarAI",
  "brand.tagline": "Satu API, Banyak Kemungkinan.",
  "nav.dashboard": "Dashboard",
  "nav.keys": "API Keys",
  "nav.wallet": "Wallet",
  "nav.usage": "Usage",
  "nav.invoices": "Invoices",
  "nav.support": "Support",
  "nav.playground": "Playground",
  "nav.docs": "Docs",
  "nav.admin": "Admin",
  "nav.login": "Masuk",
  "nav.logout": "Keluar",
  "nav.menu": "Menu",
  "shell.search": "Cari atau jalankan perintah…",
  "shell.searchShort": "Cari…",
  "shell.command.navigation": "Navigasi",
  "shell.command.actions": "Aksi",
  "shell.command.newChat": "Percakapan baru (Playground)",
  "shell.command.openDocs": "Buka dokumentasi",
  "shell.command.logout": "Keluar dari akun",
  "shell.footer": "PijarAI Console — {tagline}",

  // ── Auth ─────────────────────────────────────────────────
  "auth.login.title": "Masuk",
  "auth.register.title": "Daftar",
  "auth.login.subtitle": "Masuk ke console PijarAI Anda.",
  "auth.register.subtitle": "Buat akun PijarAI baru.",
  "auth.field.name": "Nama",
  "auth.field.email": "Email",
  "auth.field.password": "Password",
  "auth.submit.login": "Masuk",
  "auth.submit.register": "Daftar",
  "auth.submit.busy": "Memproses…",
  "auth.haveAccount": "Sudah punya akun?",
  "auth.noAccount": "Belum punya akun?",
  "auth.forgot": "Lupa password?",
  "auth.resend": "Kirim ulang email verifikasi",
  "auth.resendSent": "Email verifikasi telah dikirim ulang. Periksa inbox Anda.",
  "auth.verify.title": "Verifikasi Email",
  "auth.verify.verifying": "Memverifikasi…",
  "auth.verify.missing": "Token verifikasi tidak ditemukan.",
  "auth.verify.success": "Email {email} berhasil diverifikasi.",
  "auth.verify.failed": "Verifikasi gagal.",
  "auth.verify.goLogin": "Ke halaman masuk",
  "auth.forgot.title": "Lupa Password",
  "auth.forgot.subtitle": "Masukkan email akun Anda. Kami akan mengirim tautan untuk mengatur ulang password.",
  "auth.forgot.submit": "Kirim tautan reset",
  "auth.forgot.submitting": "Mengirim…",
  "auth.forgot.sent": "Jika email terdaftar, tautan reset telah dikirim. Periksa inbox (dan folder spam) Anda.",
  "auth.reset.title": "Atur Ulang Password",
  "auth.reset.newPassword": "Password baru",
  "auth.reset.confirm": "Konfirmasi password",
  "auth.reset.submit": "Simpan password baru",
  "auth.reset.submitting": "Menyimpan…",
  "auth.reset.mismatch": "Konfirmasi password tidak cocok.",
  "auth.reset.missingToken": "Token reset tidak ditemukan.",
  "auth.reset.requestNew": "Minta tautan baru",
  "auth.reset.success": "Password berhasil diubah. Mengalihkan ke halaman masuk…",

  // ── Dashboard ────────────────────────────────────────────
  "dashboard.title": "Dashboard",
  "dashboard.subtitle": "Ringkasan saldo token dan pemakaian akun Anda.",
  "dashboard.vault": "Vault {tier}",
  "dashboard.availableHolds": "tersedia {available} · hold {holds}",
  "dashboard.totalRequests": "Total Request",
  "dashboard.billedTokens": "Total Token Terpakai",
  "dashboard.last30d": "30 hari terakhir",

  // ── Keys ─────────────────────────────────────────────────
  "keys.title": "API Keys",
  "keys.subtitle": "Key mentah hanya ditampilkan sekali saat dibuat atau dirotasi.",
  "keys.newKey": "Key baru — simpan sekarang",
  "keys.namePlaceholder": "Nama key",
  "keys.create": "Buat Key",
  "keys.col.name": "Nama",
  "keys.col.prefix": "Prefix",
  "keys.col.status": "Status",
  "keys.col.created": "Dibuat",
  "keys.empty": "Belum ada key.",
  "keys.rotate": "Rotasi",
  "keys.revoke": "Cabut",

  // ── Wallet ───────────────────────────────────────────────
  "wallet.title": "Wallet",
  "wallet.subtitle": "Saldo token dua vault (Reguler & Premium) — persis seperti upstream.",
  "wallet.packages": "Paket Token",
  "wallet.millionTokens": "{count} juta token · {tier}",
  "wallet.buy": "Beli",
  "wallet.invoiceCreated": "Invoice dibuat.",
  "wallet.invoiceCheckout": "Invoice dibuat. Buka: {url}",
  "wallet.invoiceQris": "Invoice QRIS dibuat. Scan QR untuk membayar.",

  // ── Usage ────────────────────────────────────────────────
  "usage.title": "Usage",
  "usage.subtitle": "Riwayat pemakaian token per request.",
  "usage.col.time": "Waktu",
  "usage.col.model": "Model",
  "usage.col.vault": "Vault",
  "usage.col.prompt": "Prompt",
  "usage.col.completion": "Completion",
  "usage.col.billed": "Billed",
  "usage.col.status": "Status",
  "usage.empty": "Belum ada pemakaian.",
  "usage.estimated": " (est)",

  // ── Invoices ─────────────────────────────────────────────
  "invoices.title": "Invoices",
  "invoices.subtitle": "Riwayat tagihan top-up token Anda.",
  "invoices.col.number": "Nomor",
  "invoices.col.package": "Paket",
  "invoices.col.tier": "Tier",
  "invoices.col.tokens": "Token",
  "invoices.col.amount": "Jumlah",
  "invoices.col.status": "Status",
  "invoices.col.date": "Tanggal",
  "invoices.empty": "Belum ada invoice.",

  // ── Tickets ──────────────────────────────────────────────
  "tickets.title": "Support",
  "tickets.subtitle": "Buat tiket dan berkomunikasi dengan tim PijarAI.",
  "tickets.create": "Buat Tiket",
  "tickets.subjectPlaceholder": "Subjek",
  "tickets.messagePlaceholder": "Jelaskan masalah Anda…",
  "tickets.send": "Kirim Tiket",
  "tickets.col.subject": "Subjek",
  "tickets.col.status": "Status",
  "tickets.col.priority": "Prioritas",
  "tickets.col.messages": "Pesan",
  "tickets.col.created": "Dibuat",
  "tickets.empty": "Belum ada tiket.",
  "tickets.replyPlaceholder": "Balas…",
  "tickets.reply": "Kirim",
  "tickets.priority.LOW": "Low",
  "tickets.priority.NORMAL": "Normal",
  "tickets.priority.HIGH": "High",
  "tickets.priority.URGENT": "Urgent",

  // ── Playground ───────────────────────────────────────────
  "playground.newChat": "+ Percakapan baru",
  "playground.settings": "Pengaturan",
  "playground.exportMd": "Export .md",
  "playground.exportJson": "Export .json",
  "playground.systemPrompt": "System prompt",
  "playground.systemPromptPlaceholder": "Instruksi untuk model (opsional)",
  "playground.temperature": "Temperature: {value}",
  "playground.topP": "Top P: {value}",
  "playground.maxTokens": "Max tokens",
  "playground.empty": "Mulai percakapan. Tidak perlu API key — memakai akun Anda.",
  "playground.thinking": "Proses berpikir",
  "playground.emptyReply": "_Model tidak mengembalikan teks. Kemungkinan server upstream sedang sibuk — coba lagi atau pilih model lain._",
  "playground.usage": "{model} · prompt {prompt} · completion {completion} · total {total}",
  "playground.copy": "Copy",
  "playground.edit": "Edit",
  "playground.inputPlaceholder": "Tulis pesan… (Enter kirim, Shift+Enter baris baru)",
  "playground.send": "Kirim",
  "playground.stop": "Stop",
  "playground.regenerate": "Regenerate",
  "playground.stopped": "\n\n_[dihentikan]_",
  "playground.deleteChat": "Hapus",
  "playground.roleYou": "You",
  "playground.roleAi": "AI",
  "playground.untitled": "Percakapan baru",

  // ── Admin: shell/nav ─────────────────────────────────────
  "admin.nav.overview": "Overview",
  "admin.nav.customers": "Customers",
  "admin.nav.finance": "Finance",
  "admin.nav.models": "Models",
  "admin.nav.providers": "Providers",
  "admin.nav.upstreamQuota": "Kuota Upstream",
  "admin.nav.reconciliation": "Reconciliation",
  "admin.nav.support": "Support",
  "admin.nav.backups": "Backups",
  "admin.nav.audit": "Audit Log",

  // ── Admin: overview ──────────────────────────────────────
  "adminOverview.title": "Overview",
  "adminOverview.subtitle": "Ringkasan platform: customer, pendapatan, model, dan pemakaian (30 hari).",
  "adminOverview.customers": "Customers",
  "adminOverview.customersActive": "{count} aktif",
  "adminOverview.revenue": "Pendapatan",
  "adminOverview.paidDeposits": "{count} deposit lunas",
  "adminOverview.modelsEnabled": "Model Aktif",
  "adminOverview.modelsAvailable": "tersedia untuk customer",
  "adminOverview.requests": "Request (30h)",
  "adminOverview.tokensUsed": "{count} token terpakai",

  // ── Admin: customers ─────────────────────────────────────
  "adminCustomers.title": "Customers",
  "adminCustomers.subtitle": "Kelola akun customer: status, saldo, dan refund.",
  "adminCustomers.searchPlaceholder": "Cari email/nama…",
  "adminCustomers.allStatus": "Semua status",
  "adminCustomers.col.email": "Email",
  "adminCustomers.col.name": "Nama",
  "adminCustomers.col.status": "Status",
  "adminCustomers.col.regular": "Reguler",
  "adminCustomers.col.premium": "Premium",
  "adminCustomers.col.actions": "Aksi",
  "adminCustomers.empty": "Tidak ada customer.",
  "adminCustomers.detail": "Detail",
  "adminCustomers.suspend": "Suspend",
  "adminCustomers.activate": "Aktifkan",
  "adminCustomers.deleteConfirm": "Hapus customer {email}? Tindakan ini permanen.",
  "adminCustomers.mirrorKey": "Mirror key",
  "adminCustomers.mirrorKeyHave": "ada",
  "adminCustomers.mirrorKeyNone": "belum",
  "adminCustomers.provision": "Provision sekarang",
  "adminCustomers.refundTitle": "Refund / Kredit",
  "adminCustomers.reasonPlaceholder": "Alasan",
  "adminCustomers.creditToVault": "Kredit ke vault",
  "adminCustomers.emailVerified": "email terverifikasi",
  "adminCustomers.emailUnverified": "email belum verifikasi",

  // ── Admin: finance ───────────────────────────────────────
  "adminFinance.title": "Finance",
  "adminFinance.subtitle": "Kelola paket token. Penyesuaian saldo & refund dilakukan dari halaman Customers.",
  "adminFinance.addPackage": "Tambah Paket",
  "adminFinance.col.label": "Label",
  "adminFinance.col.tier": "Tier",
  "adminFinance.col.tokens": "Token",
  "adminFinance.col.price": "Harga",
  "adminFinance.col.margin": "Margin/1M",
  "adminFinance.col.active": "Aktif",
  "adminFinance.col.actions": "Aksi",
  "adminFinance.placeholderLabel": "Label",
  "adminFinance.placeholderTokens": "Token",
  "adminFinance.placeholderPrice": "Harga (Rp)",
  "adminFinance.add": "Tambah",
  "adminFinance.deactivate": "Nonaktifkan",
  "adminFinance.activate": "Aktifkan",

  // ── Admin: models ────────────────────────────────────────
  "adminModels.title": "Models",
  "adminModels.subtitle": "Sinkron katalog dari upstream dan atur tier/multiplier/status.",
  "adminModels.sync": "Sinkron dari Upstream",
  "adminModels.synced": "Sinkron selesai: {count} model.",
  "adminModels.col.modelId": "Model ID",
  "adminModels.col.name": "Nama",
  "adminModels.col.provider": "Provider",
  "adminModels.col.tier": "Tier",
  "adminModels.col.multiplier": "Multiplier",
  "adminModels.col.status": "Status",
  "adminModels.col.actions": "Aksi",
  "adminModels.deactivate": "Nonaktifkan",
  "adminModels.activate": "Aktifkan",

  // ── Admin: providers ─────────────────────────────────────
  "adminProviders.title": "Provider Upstream",
  "adminProviders.subtitle": "Satu Base URL dan master API key untuk model Regular dan Premium.",
  "adminProviders.connectTitle": "Koneksi WeizeRouter",
  "adminProviders.status": "Status:",
  "adminProviders.statusRegistered": "Terdaftar di 9Router",
  "adminProviders.statusStored": "Key tersimpan, belum semua tier terdaftar",
  "adminProviders.statusIncomplete": "Belum lengkap",
  "adminProviders.statusLoading": "Memuat konfigurasi...",
  "adminProviders.mixedUrls": "Konfigurasi lama memiliki URL berbeda. Menyimpan akan memakai URL di bawah untuk kedua tier.",
  "adminProviders.baseUrl": "Base URL",
  "adminProviders.masterKey": "Master API Key",
  "adminProviders.masterKeyPlaceholderKeep": "Kosongkan untuk mempertahankan key tersimpan",
  "adminProviders.masterKeyPlaceholderNew": "Masukkan master API key",
  "adminProviders.keyNote": "Key baru digunakan untuk kedua tier dan disimpan terenkripsi. Key lama tidak ditampilkan. Kategori dan tarif tetap diatur per model.",
  "adminProviders.routerAdmin": "Akses Admin 9Router",
  "adminProviders.routerAdminSaved": "(tersimpan)",
  "adminProviders.routerAdminNeeded": "(perlu diisi)",
  "adminProviders.routerAdminLabel": "Password Admin 9Router",
  "adminProviders.routerAdminPlaceholder": "Kosongkan untuk mempertahankan password tersimpan",
  "adminProviders.routerAdminNote": "Password dashboard 9Router, bukan password login PijarAI atau master API key. Disimpan terenkripsi dan langsung digunakan tanpa restart.",
  "adminProviders.submit": "Simpan & Hubungkan",
  "adminProviders.submitting": "Menghubungkan...",
  "adminProviders.note": "Pendaftaran bukan tes inferensi. Koneksi yang sudah terdaftar dipakai kembali jika pengaturan tidak berubah.",
  "adminProviders.manageModels": "Kelola dan sinkronkan model",
  "adminProviders.savedAll": "Konfigurasi tersimpan dan kedua tier terdaftar di 9Router. Sinkronkan model di halaman Models.",
  "adminProviders.savedPartial": "Konfigurasi tersimpan, tetapi belum semua tier terdaftar. {errors}",

  // ── Admin: upstream quota ────────────────────────────────
  "adminQuota.title": "Kuota Upstream",
  "adminQuota.subtitle":
    "WeizeRouter tidak menyediakan API saldo. Catat saldo dari panel WeizeRouter di sini; PijarAI menghitung pemakaian dan menandai tier habis otomatis saat upstream membalas 402.",
  "adminQuota.exhausted": "Tier {tier} HABIS — model tier ini ditolak sampai dipulihkan.",
  "adminQuota.col.tier": "Vault",
  "adminQuota.col.balance": "Saldo dicatat",
  "adminQuota.col.consumed": "Terpakai sejak cek",
  "adminQuota.col.remaining": "Sisa",
  "adminQuota.col.threshold": "Ambang",
  "adminQuota.col.status": "Status",
  "adminQuota.col.checked": "Dicek",
  "adminQuota.status.ok": "Tersedia",
  "adminQuota.status.exhausted": "Habis",
  "adminQuota.status.low": "Menipis",
  "adminQuota.form.title": "Catat saldo baru",
  "adminQuota.form.balance": "Saldo (token)",
  "adminQuota.form.threshold": "Ambang peringatan (token)",
  "adminQuota.form.note": "Catatan (opsional)",
  "adminQuota.form.save": "Simpan saldo",
  "adminQuota.form.saved": "Saldo tersimpan.",
  "adminQuota.recover": "Tandai pulih",
  "adminQuota.recovered": "Tier {tier} ditandai pulih.",

  // ── Admin: reconciliation ────────────────────────────────
  "adminReconciliation.title": "Reconciliation",
  "adminReconciliation.subtitle": "Perbandingan token PijarAI vs upstream per vault (job harian).",
  "adminReconciliation.col.start": "Mulai",
  "adminReconciliation.col.finish": "Selesai",
  "adminReconciliation.col.status": "Status",
  "adminReconciliation.col.diffs": "Jumlah Diff",
  "adminReconciliation.empty": "Belum ada run.",

  // ── Admin: support ───────────────────────────────────────
  "adminSupport.title": "Support",
  "adminSupport.subtitle": "Tiket customer. Balas dan ubah status.",
  "adminSupport.col.subject": "Subjek",
  "adminSupport.col.status": "Status",
  "adminSupport.col.priority": "Prioritas",
  "adminSupport.col.messages": "Pesan",
  "adminSupport.col.created": "Dibuat",
  "adminSupport.empty": "Belum ada tiket.",
  "adminSupport.replyPlaceholder": "Balas…",
  "adminSupport.send": "Kirim",
  "adminSupport.setStatus": "Set {status}",

  // ── Admin: backups ───────────────────────────────────────
  "adminBackups.title": "Backup Database",
  "adminBackups.subtitle": "Dump harian PostgreSQL (job 02:00). Unduh untuk menyimpan salinan di luar server.",
  "adminBackups.runNow": "Buat backup sekarang",
  "adminBackups.queueing": "Mengantre…",
  "adminBackups.reload": "Muat ulang",
  "adminBackups.dir": "Direktori:",
  "adminBackups.col.name": "Nama",
  "adminBackups.col.size": "Ukuran",
  "adminBackups.col.time": "Waktu",
  "adminBackups.empty": "Belum ada backup. Backup pertama dibuat pada job harian berikutnya.",
  "adminBackups.download": "Unduh",
  "adminBackups.downloading": "Mengunduh…",
  "adminBackups.queued": "Backup dimasukkan ke antrean. Muat ulang tabel beberapa saat lagi.",

  // ── Admin: audit ─────────────────────────────────────────
  "adminAudit.title": "Audit Log",
  "adminAudit.subtitle": "Jejak perubahan saldo, konfigurasi provider, dan status customer.",
  "adminAudit.col.time": "Waktu",
  "adminAudit.col.actor": "Aktor",
  "adminAudit.col.action": "Aksi",
  "adminAudit.col.entity": "Entity",
  "adminAudit.col.entityId": "Entity ID",
  "adminAudit.empty": "Belum ada audit.",

  // ── Landing ──────────────────────────────────────────────
  "landing.badge": "Platform Reseller API AI",
  "landing.title": "Satu API, Banyak Kemungkinan.",
  "landing.subtitle": "Gateway OpenAI-compatible dengan dua vault token, billing idempotent, dan console untuk mengelola key, saldo, usage, serta playground — semuanya dalam satu tempat.",
  "landing.cta.dashboard": "Buka Console",
  "landing.cta.docs": "Lihat Dokumentasi",
  "landing.cta.playground": "Coba Playground",
  "landing.feature.keys.title": "API Keys",
  "landing.feature.keys.desc": "Buat, rotasi, dan cabut key dengan sekali klik.",
  "landing.feature.wallet.title": "Dua Vault Token",
  "landing.feature.wallet.desc": "Saldo Reguler & Premium terpisah, persis seperti upstream.",
  "landing.feature.billing.title": "Billing Idempotent",
  "landing.feature.billing.desc": "Saldo tak pernah negatif; setiap mutasi token tercatat.",
  "landing.feature.playground.title": "Playground Streaming",
  "landing.feature.playground.desc": "Uji model secara real-time tanpa menulis kode.",
  "landing.why.title": "Dibangun untuk developer",
  "landing.why.openai": "OpenAI-compatible",
  "landing.why.openaiDesc": "Ganti base URL dan pakai SDK yang sudah Anda kenal.",
  "landing.why.anthropic": "Endpoint Anthropic",
  "landing.why.anthropicDesc": "Dukungan /v1/messages untuk klien Claude.",
  "landing.why.billing": "Billing idempotent",
  "landing.why.billingDesc": "Saldo tak pernah negatif; setiap mutasi tercatat.",
  "landing.footer.tagline": "PijarAI — {tagline}",
};

const en: Partial<Dict> = {};

function merge(base: Dict, over: Partial<Dict>): Dict {
  const out: Dict = { ...base };
  for (const [key, value] of Object.entries(over)) {
    if (value !== undefined) out[key] = value;
  }
  return out;
}

const dictionaries: Record<Locale, Dict> = { id, en: merge(id, en) };

let current: Locale = "id";

export function setLocale(locale: Locale): void {
  current = locale;
}

export function getLocale(): Locale {
  return current;
}

/** Translate a key, interpolating `{param}` placeholders. */
export function t(key: string, params?: Record<string, string | number>): string {
  const dict = dictionaries[current];
  const raw = dict[key] ?? dictionaries.id[key] ?? key;
  if (!params) return raw;
  return raw.replace(/\{(\w+)\}/g, (_m, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : `{${name}}`,
  );
}
