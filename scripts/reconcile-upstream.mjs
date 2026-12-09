#!/usr/bin/env node
/**
 * PijarAI — rekonsiliasi 1 request terkontrol terhadap saldo upstream.
 *
 * Tujuan: membuktikan apakah debit PijarAI SAMA dengan potongan token di
 * WeizeRouter untuk satu request nyata, sehingga multiplier tiap model bisa
 * diverifikasi (bukan ditebak).
 *
 * Alur:
 *   1. Minta Anda memasukkan saldo WeizeRouter SEBELUM (dari panel/bot).
 *   2. Snapshot wallet + usage customer.
 *   3. Kirim SATU request /v1/chat/completions (non-stream).
 *   4. Snapshot lagi -> debit PijarAI (billed) = selisih usage.
 *   5. Minta Anda memasukkan saldo WeizeRouter SESUDAH.
 *   6. Hitung selisih upstream dan bandingkan dengan debit PijarAI.
 *
 * Pakai customer canary dengan saldo kecil. Tidak membuat/menghapus data dan
 * tidak menambah saldo. Kredensial tidak pernah dikirim ke mana pun selain API
 * PijarAI Anda sendiri.
 *
 * Jalankan di VPS:
 *   export API_BASE_URL=https://api.pijarai.id
 *   export RC_EMAIL='canary@pijarai.test' RC_TIER=REGULAR
 *   export RC_MODEL='weizerouter-regular/wz/...' RC_API_KEY='pk_live_...'
 *   read -rsp 'Password canary: ' RC_PASSWORD; export RC_PASSWORD
 *   node scripts/reconcile-upstream.mjs
 *   unset RC_PASSWORD RC_API_KEY
 */

import { createInterface } from "node:readline/promises";

const base = new URL(process.env.API_BASE_URL || "http://localhost:3001");
const email = process.env.RC_EMAIL;
const password = process.env.RC_PASSWORD;
const apiKey = process.env.RC_API_KEY;
const model = process.env.RC_MODEL;
const tier = process.env.RC_TIER || "REGULAR";
const prompt = process.env.RC_PROMPT || "Balas satu kata: halo";

const rl = createInterface({ input: process.stdin, output: process.stdout });

function fmt(n) {
  return Number(n).toLocaleString("id-ID");
}

async function api(path, { token, body } = {}) {
  const res = await fetch(new URL(path, base), {
    method: body ? "POST" : "GET",
    redirect: "error",
    signal: AbortSignal.timeout(120_000),
    headers: {
      ...(token && { authorization: `Bearer ${token}` }),
      ...(body && { "content-type": "application/json" }),
    },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON */
  }
  if (!res.ok) {
    const msg = json?.error?.message ?? `HTTP ${res.status}`;
    throw new Error(`${path}: ${msg}`);
  }
  return json;
}

async function snapshot(token) {
  const wallet = await api("/me/wallet", { token });
  const usage = await api("/me/usage/overview", { token });
  const balance = wallet.balances.find((b) => b.tier === tier)?.balanceTokens;
  if (!Number.isSafeInteger(balance)) throw new Error(`Tidak ada vault ${tier}`);
  return {
    balance,
    requests: usage.totals.requests,
    billed: usage.totals.billedTokens,
    prompt: usage.totals.promptTokens,
    completion: usage.totals.completionTokens,
  };
}

async function askBalance(label) {
  const raw = (await rl.question(`Saldo WeizeRouter ${tier} ${label} (angka saja): `)).replace(/[.\s,_]/g, "");
  const n = Number(raw);
  if (!Number.isSafeInteger(n)) throw new Error(`Angka saldo tidak valid: "${raw}"`);
  return n;
}

async function main() {
  if (!email || !password || !apiKey || !model) {
    throw new Error(
      "INCOMPLETE: set RC_EMAIL, RC_PASSWORD, RC_API_KEY, RC_MODEL (dan RC_TIER bila PREMIUM).",
    );
  }
  if (
    base.protocol !== "https:" &&
    !(base.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname))
  ) {
    throw new Error("Kredensial hanya boleh lewat HTTPS (kecuali loopback).");
  }

  console.log(`\nRekonsiliasi upstream → ${base.origin}`);
  console.log(`Model: ${model} · Vault: ${tier}\n`);

  const upstreamBefore = await askBalance("SEBELUM");

  const { accessToken } = await api("/auth/login", { body: { email, password } });
  if (!accessToken) throw new Error("Login canary gagal");

  const before = await snapshot(accessToken);
  console.log(`\nSnapshot awal: saldo vault ${fmt(before.balance)} · request ${before.requests}`);

  console.log("Mengirim 1 request...");
  const res = await api("/v1/chat/completions", {
    token: apiKey,
    body: { model, max_tokens: 64, messages: [{ role: "user", content: prompt }] },
  });
  const usage = res.usage ?? {};
  const promptTokens = usage.prompt_tokens ?? 0;
  const completionTokens = usage.completion_tokens ?? 0;
  const totalTokens = promptTokens + completionTokens;

  const after = await snapshot(accessToken);
  const billedDelta = after.billed - before.billed;
  const balanceDelta = before.balance - after.balance;
  const reqDelta = after.requests - before.requests;

  console.log("\n--- Hasil PijarAI ---");
  console.log(`request baru    : ${reqDelta}`);
  console.log(`prompt token    : ${fmt(promptTokens)}`);
  console.log(`completion token: ${fmt(completionTokens)}`);
  console.log(`total token     : ${fmt(totalTokens)}`);
  console.log(`billed PijarAI  : ${fmt(billedDelta)} (saldo vault turun ${fmt(balanceDelta)})`);

  const upstreamAfter = await askBalance("SESUDAH");
  const upstreamDelta = upstreamBefore - upstreamAfter;

  const pijaraiMultiplier = totalTokens > 0 ? billedDelta / totalTokens : 0;
  const upstreamMultiplier = totalTokens > 0 ? upstreamDelta / totalTokens : 0;

  console.log("\n--- Perbandingan ---");
  console.log(`potongan WeizeRouter : ${fmt(upstreamDelta)}`);
  console.log(`debit PijarAI        : ${fmt(billedDelta)}`);
  console.log(`multiplier efektif PijarAI : ${pijaraiMultiplier.toFixed(4)}`);
  console.log(`multiplier efektif upstream: ${upstreamMultiplier.toFixed(4)}`);

  const diff = upstreamDelta - billedDelta;
  console.log(`selisih (upstream - PijarAI): ${fmt(diff)}`);

  if (upstreamDelta === 0) {
    console.log(
      "\n⚠️  WeizeRouter tidak mencatat potongan (0). Kemungkinan saldo panel tidak realtime, atau request belum terpotong. Cek ulang panel beberapa menit lagi.",
    );
  } else if (Math.abs(diff) <= Math.max(1, Math.round(0.02 * upstreamDelta))) {
    console.log("\n✅ COCOK: debit PijarAI sepadan dengan potongan upstream (dalam 2%).");
  } else {
    const suggested = totalTokens > 0 ? upstreamMultiplier : 0;
    console.log(
      `\n❌ BEDA: PijarAI menagih ${fmt(billedDelta)}, upstream memotong ${fmt(upstreamDelta)}.`,
    );
    console.log(
      `   Set multiplier model ini ke sekitar ${suggested.toFixed(4)} di Admin → Models agar sepadan.`,
    );
  }
}

main()
  .catch((error) => {
    console.error(`\n${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => rl.close());
