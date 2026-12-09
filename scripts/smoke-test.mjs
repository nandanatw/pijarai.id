#!/usr/bin/env node
// Use an isolated, verified, budget-limited customer. Never mint funds or delete customer data.
const base = new URL(process.env.API_BASE_URL || 'http://localhost:3001');
const model = process.env.SMOKE_MODEL;
const tier = process.env.SMOKE_TIER || 'REGULAR';
const email = process.env.SMOKE_EMAIL;
const password = process.env.SMOKE_PASSWORD;
const key = process.env.SMOKE_API_KEY;

async function call(path, { token, body } = {}) {
  const res = await fetch(new URL(path, base), {
    method: body ? 'POST' : 'GET',
    redirect: 'error',
    signal: AbortSignal.timeout(90_000),
    headers: { ...(token && { authorization: `Bearer ${token}` }), ...(body && { 'content-type': 'application/json' }) },
    body: body && JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res;
}

async function main() {
  if (!email || !password || !model || !key || !['REGULAR', 'PREMIUM'].includes(tier)) {
    throw new Error('INCOMPLETE: set SMOKE_EMAIL, SMOKE_PASSWORD, SMOKE_API_KEY, SMOKE_MODEL and the matching SMOKE_TIER.');
  }
  if (base.protocol !== 'https:' && !(base.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname))) {
    throw new Error('Credentials require HTTPS outside loopback.');
  }
  await call('/health/live');
  const { accessToken } = await (await call('/auth/login', { body: { email, password } })).json();
  if (!accessToken) throw new Error('Customer session missing');
  const me = await (await call('/auth/me', { token: accessToken })).json();
  if (me.role !== 'CUSTOMER') throw new Error('Use a dedicated customer account');
  const forbidden = await fetch(new URL('/admin/overview', base), { headers: { authorization: `Bearer ${accessToken}` }, redirect: 'error', signal: AbortSignal.timeout(15_000) });
  if (![401, 403].includes(forbidden.status)) throw new Error('Staff isolation check failed');
  console.log('PASS customer session and staff boundary');
  async function snapshot() {
    const { balances } = await (await call('/me/wallet', { token: accessToken })).json();
    const { totals } = await (await call('/me/usage/overview', { token: accessToken })).json();
    const balance = balances.find(b => b.tier === tier)?.balanceTokens;
    if (!Number.isSafeInteger(balance) || !Number.isSafeInteger(totals.requests)) throw new Error('Missing balance or usage');
    return { balance, requests: totals.requests, billed: totals.billedTokens };
  }
  const before = await snapshot();
  const body = { model, max_tokens: 32, messages: [{ role: 'user', content: 'Balas singkat: halo' }] };
  const json = await (await call('/v1/chat/completions', { token: key, body })).json();
  if (!json.choices?.length) throw new Error('No chat response');
  const stream = await (await call('/v1/chat/completions', { token: key, body: { ...body, stream: true } })).text();
  if (!/^data:\s*\[DONE\]\s*$/m.test(stream)) throw new Error('Incomplete stream');
  const after = await snapshot();
  if (after.requests !== before.requests + 2 || before.balance <= after.balance || before.balance - after.balance !== after.billed - before.billed) throw new Error('Canary billing and usage do not reconcile');
  console.log('PASS chat, complete stream and matching wallet debit for two settled requests');
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
