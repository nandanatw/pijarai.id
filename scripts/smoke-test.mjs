#!/usr/bin/env node
/**
 * PijarAI — smoke test otomatis end-to-end.
 *
 * Menguji seluruh alur inti terhadap API yang sedang berjalan: login admin,
 * registrasi customer, provisioning, pembuatan API key, top-up vault, panggilan
 * gateway (/v1/chat/completions, streaming & non-stream), verifikasi saldo turun
 * + usage tercatat, lalu cleanup. Mengeluarkan PASS/FAIL per langkah dan exit
 * code 0 (semua lulus) / 1 (ada gagal).
 *
 * Jalankan di VPS (atau lokal) setelah stack hidup:
 *
 *   API_BASE_URL=http://localhost:3001 \
 *   ADMIN_EMAIL=admin@pijarai.id \
 *   ADMIN_PASSWORD='<SEED_ADMIN_PASSWORD>' \
 *   node scripts/smoke-test.mjs
 *
 * Untuk menguji upstream nyata (WeizeRouter via 9Router), pastikan
 * UPSTREAM_DRIVER=ninrouter dan master key sudah didaftarkan. Untuk uji cepat
 * tanpa upstream, set UPSTREAM_DRIVER=mock di API.
 */

const BASE = (process.env.API_BASE_URL ?? "http://localhost:3001").replace(/\/+$/, "");
const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? "admin@pijarai.id";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? "";
const TIER = process.env.SMOKE_TIER ?? "REGULAR";
const FUND_TOKENS = Number(process.env.SMOKE_FUND_TOKENS ?? 1_000_000);
const MODEL = process.env.SMOKE_MODEL ?? ""; // empty = pick first available

let passed = 0;
let failed = 0;
const cleanup = { adminToken: "", customerId: "" };

function ok(name, detail = "") {
  passed += 1;
  console.log(`  \x1b[32mPASS\x1b[0m  ${name}${detail ? ` — ${detail}` : ""}`);
}
function fail(name, detail = "") {
  failed += 1;
  console.log(`  \x1b[31mFAIL\x1b[0m  ${name}${detail ? ` — ${detail}` : ""}`);
}
function step(title) {
  console.log(`\n\x1b[1m▶ ${title}\x1b[0m`);
}

async function req(path, { method = "GET", token, body, raw = false } = {}) {
  const headers = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON (e.g. SSE) */
  }
  return { status: res.status, ok: res.ok, json, text, raw };
}

async function main() {
  console.log(`\x1b[1mPijarAI smoke test\x1b[0m → ${BASE}`);

  // ── 1. Health ──────────────────────────────────────────────
  step("1. Health");
  {
    const r = await req("/health/live");
    r.ok ? ok("API hidup") : fail("API hidup", `status ${r.status}`);
  }

  // ── 2. Login admin ─────────────────────────────────────────
  step("2. Login admin");
  if (!ADMIN_PASSWORD) {
    fail("ADMIN_PASSWORD tidak diisi (set env ADMIN_PASSWORD)");
    return finish();
  }
  {
    const r = await req("/auth/login", { method: "POST", body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
    if (r.ok && r.json?.accessToken) {
      cleanup.adminToken = r.json.accessToken;
      ok("Login admin", `role=${r.json.user?.role}`);
    } else {
      fail("Login admin", r.json?.error?.message ?? `status ${r.status}`);
      return finish();
    }
  }

  // ── 3. Registrasi customer uji ─────────────────────────────
  step("3. Registrasi customer uji");
  const stamp = Date.now();
  const email = `smoke_${stamp}@pijarai.test`;
  const password = "SmokeTest!123456";
  let customerToken = "";
  {
    const r = await req("/auth/register", { method: "POST", body: { email, name: "Smoke Test", password } });
    if (r.ok && r.json?.id) {
      cleanup.customerId = r.json.id;
      ok("Registrasi customer", email);
    } else {
      fail("Registrasi customer", r.json?.error?.message ?? `status ${r.status}`);
      return finish();
    }
    const lr = await req("/auth/login", { method: "POST", body: { email, password } });
    if (lr.ok && lr.json?.accessToken) {
      customerToken = lr.json.accessToken;
      ok("Login customer");
    } else {
      const msg = lr.json?.error?.message ?? `status ${lr.status}`;
      if (/verifikasi/i.test(msg)) {
        console.log(
          `  \x1b[33mSKIP\x1b[0m  Login customer — EMAIL_REQUIRE_VERIFICATION aktif.\n` +
            `        Untuk smoke test, set EMAIL_REQUIRE_VERIFICATION=false di .env lalu restart API.`,
        );
        await finish();
        return;
      }
      fail("Login customer", msg);
    }
  }

  // ── 4. Top-up vault (admin adjust) ─────────────────────────
  step("4. Top-up vault customer (admin)");
  {
    const r = await req(`/admin/finance/customers/${cleanup.customerId}/adjust`, {
      method: "POST",
      token: cleanup.adminToken,
      body: { tier: TIER, tokens: FUND_TOKENS, direction: "CREDIT", reason: "smoke test fund" },
    });
    r.ok ? ok(`Vault ${TIER} diisi`, `${FUND_TOKENS.toLocaleString("id-ID")} token`) : fail("Top-up vault", r.json?.error?.message ?? `status ${r.status}`);
  }

  // ── 5. Buat API key customer ───────────────────────────────
  step("5. Buat API key customer");
  let apiKey = "";
  {
    const r = await req("/me/keys", { method: "POST", token: customerToken, body: { name: "smoke" } });
    if (r.ok && r.json?.key) {
      apiKey = r.json.key;
      ok("API key dibuat", `${r.json.key.slice(0, 12)}…`);
    } else {
      fail("API key dibuat", r.json?.error?.message ?? `status ${r.status}`);
      return finish();
    }
  }

  // ── 6. Katalog model ───────────────────────────────────────
  step("6. Katalog model");
  let model = MODEL;
  {
    const r = await req("/v1/models", { token: apiKey });
    const list = r.json?.data ?? [];
    if (r.ok && list.length > 0) {
      if (!model) {
        const preferred = list.find((m) => m.pijarai?.tier === TIER) ?? list[0];
        model = preferred.id;
      }
      ok("Model tersedia", `${list.length} model, dipakai: ${model}`);
    } else {
      fail("Model tersedia", "katalog kosong — jalankan Admin → Models → Sinkron");
      return finish();
    }
  }

  // ── 7. Wallet sebelum ──────────────────────────────────────
  step("7. Gateway — non-stream");
  const before = await balanceOf(customerToken, TIER);

  // ── 8. Panggilan non-stream ────────────────────────────────
  {
    const r = await req("/v1/chat/completions", {
      method: "POST",
      token: apiKey,
      body: { model, messages: [{ role: "user", content: "Balas singkat: halo" }], max_tokens: 64 },
    });
    if (r.ok && r.json?.choices) {
      const u = r.json.usage;
      ok("Chat non-stream berhasil", u ? `prompt=${u.prompt_tokens} completion=${u.completion_tokens}` : "tanpa usage (fallback estimasi)");
    } else {
      fail("Chat non-stream", r.json?.error?.message ?? `status ${r.status}`);
    }
  }

  // ── 9. Panggilan streaming ─────────────────────────────────
  step("9. Gateway — streaming");
  {
    try {
      const res = await fetch(`${BASE}/v1/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ model, messages: [{ role: "user", content: "Hitung 1 sampai 3" }], stream: true, max_tokens: 64 }),
      });
      if (!res.ok || !res.body) {
        fail("Chat streaming", `status ${res.status}`);
      } else {
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let sawDone = false;
        let bytes = 0;
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          bytes += value?.byteLength ?? 0;
          if (dec.decode(value, { stream: true }).includes("[DONE]")) sawDone = true;
        }
        bytes > 0 && sawDone
          ? ok("Chat streaming", `${bytes} byte, [DONE] diterima`)
          : fail("Chat streaming", sawDone ? "tanpa data" : "tanpa [DONE]");
      }
    } catch (e) {
      fail("Chat streaming", e.message);
    }
  }

  // ── 10. Verifikasi saldo turun + usage ─────────────────────
  step("10. Verifikasi billing");
  {
    const after = await balanceOf(customerToken, TIER);
    if (before !== null && after !== null) {
      after < before
        ? ok("Saldo vault turun", `${before.toLocaleString("id-ID")} → ${after.toLocaleString("id-ID")}`)
        : fail("Saldo vault turun", `tidak berubah (${after})`);
    } else {
      fail("Baca saldo vault");
    }
    const r = await req("/me/usage/overview", { token: customerToken });
    const reqs = r.json?.totals?.requests ?? 0;
    reqs > 0 ? ok("Usage tercatat", `${reqs} request`) : fail("Usage tercatat", "0 request");
  }

  // ── 11. Endpoint admin tambahan ────────────────────────────
  step("11. Endpoint admin");
  {
    const ov = await req("/admin/overview", { token: cleanup.adminToken });
    ov.ok ? ok("Admin overview") : fail("Admin overview", `status ${ov.status}`);
    const lq = await req("/admin/upstream-quota", { token: cleanup.adminToken });
    lq.ok ? ok("Admin kuota upstream") : fail("Admin kuota upstream", `status ${lq.status}`);
    const lg = await req("/admin/finance/ledger", { token: cleanup.adminToken });
    lg.ok ? ok("Admin ledger") : fail("Admin ledger", `status ${lg.status}`);
  }

  await finish();
}

async function balanceOf(token, tier) {
  const r = await req("/me/wallet", { token });
  if (!r.ok) return null;
  const b = (r.json?.balances ?? []).find((x) => x.tier === tier);
  return b ? b.balanceTokens : null;
}

async function finish() {
  // ── Cleanup: hapus customer uji ────────────────────────────
  if (cleanup.adminToken && cleanup.customerId) {
    step("Cleanup");
    const r = await req(`/admin/customers/${cleanup.customerId}`, { method: "DELETE", token: cleanup.adminToken });
    r.ok ? ok("Customer uji dihapus") : fail("Customer uji dihapus", `status ${r.status}`);
  }
  console.log(`\n\x1b[1mRingkasan:\x1b[0m ${passed} PASS, ${failed} FAIL`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error(`\n\x1b[31mError tak terduga:\x1b[0m ${e.message}`);
  process.exit(1);
});
