"use client";

/**
 * Minimal browser API client for PijarAI Console. Stores the access token in
 * localStorage (dev-friendly); production should prefer httpOnly cookies.
 */
const BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:3001";
const TOKEN_KEY = "pijarai_access_token";
const REFRESH_KEY = "pijarai_refresh_token";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

function getRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(REFRESH_KEY);
}

export function setTokens(accessToken: string, refreshToken?: string): void {
  window.localStorage.setItem(TOKEN_KEY, accessToken);
  if (refreshToken) window.localStorage.setItem(REFRESH_KEY, refreshToken);
}

export function clearTokens(): void {
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(REFRESH_KEY);
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface HealthProbeResult {
  upstreamModelId: string;
  tier: string;
  status: string;
  statusCode: number | null;
  latencyMs: number;
  detail?: string;
}

export interface HealthStatus {
  running: boolean;
  done: boolean;
  total: number;
  completed: number;
  startedAt: string | null;
  finishedAt: string | null;
  error?: string;
  results: HealthProbeResult[];
  summary: {
    ok: number;
    revoked: number;
    auth_error: number;
    busy: number;
    upstream_error: number;
    timeout: number;
    no_key: number;
  };
}

/** De-dupe concurrent refreshes so a burst of 401s triggers one refresh. */
let refreshInFlight: Promise<boolean> | null = null;

async function refreshAccessToken(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    const refreshToken = getRefreshToken();
    if (!refreshToken) return false;
    try {
      const res = await fetch(`${BASE}/auth/refresh`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) return false;
      const data = (await res.json()) as { accessToken: string; refreshToken: string };
      setTokens(data.accessToken, data.refreshToken);
      return true;
    } catch {
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

const isStaffPath = (path: string) => /^\/(admin|staff)(?:\/|\?|$)/.test(path);
export const STAFF_EXPIRED = "pijarai:staff-expired";

async function staffFetch(path: string, init: RequestInit) {
  const headers = new Headers(init.headers);
  headers.delete("authorization");
  const res = await fetch(`${BASE}${path}`, { ...init, headers, credentials: "include", cache: "no-store" });
  if (res.status === 401 && path.startsWith("/admin/")) window.dispatchEvent(new Event(STAFF_EXPIRED));
  return res;
}

async function request<T>(path: string, init: RequestInit = {}, auth = true): Promise<T> {
  const run = async (): Promise<Response> => {
    const headers: Record<string, string> = {
      // Only declare a JSON body when one is actually sent; Fastify rejects an
      // empty body that claims to be application/json.
      ...(init.body !== undefined ? { "content-type": "application/json" } : {}),
      ...((init.headers as Record<string, string>) ?? {}),
    };
    if (isStaffPath(path)) return staffFetch(path, { ...init, headers });
    if (auth) {
      const token = getToken();
      if (token) headers.authorization = `Bearer ${token}`;
    }
    return fetch(`${BASE}${path}`, { ...init, headers });
  };

  let res = await run();

  // Access token expired: refresh once and retry (never on the refresh call).
  if (res.status === 401 && auth && !isStaffPath(path) && !path.startsWith("/auth/refresh")) {
    if (await refreshAccessToken()) {
      res = await run();
    } else {
      clearTokens();
    }
  }

  const text = await res.text();
  const payload = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const message =
      (payload && (payload.error?.message ?? payload.message)) || `Request failed (${res.status})`;
    throw new ApiError(res.status, message);
  }
  return payload as T;
}

export const api = {
  staff: {
    login: (email: string, password: string) => request("/staff/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }),
    me: () => request<{ email: string; role: string; status: string; staffRole?: string; permissions?: string[] }>("/staff/auth/me"),
    logout: () => request("/staff/auth/logout", { method: "POST" }),
    sessions: () =>
      request<Array<{ createdAt: string; expiresAt: string; current: boolean }>>("/staff/auth/sessions"),
    revokeOtherSessions: () =>
      request<{ revoked: number }>("/staff/auth/sessions/revoke-others", { method: "POST" }),
    revokeAllSessions: () =>
      request<{ revoked: number }>("/staff/auth/sessions/revoke-all", { method: "POST" }),
  },
  base: BASE,
  /** Public URL that starts the Google OAuth flow (redirect the browser here). */
  googleAuthUrl: () => `${BASE}/auth/google`,
  /** Authenticated fetch with the session token attached (used for SSE). */
  authFetch: (path: string, init: RequestInit = {}) => {
    if (isStaffPath(path)) return staffFetch(path, init);
    const headers: Record<string, string> = { ...((init.headers as Record<string, string>) ?? {}) };
    const token = getToken();
    if (token) headers.authorization = `Bearer ${token}`;
    return fetch(`${BASE}${path}`, { ...init, headers });
  },
  login: (email: string, password: string) =>
    request<{ accessToken: string; refreshToken: string; user: unknown }>(
      "/auth/login",
      { method: "POST", body: JSON.stringify({ email, password }) },
      false,
    ),
  register: (email: string, name: string, password: string) =>
    request("/auth/register", { method: "POST", body: JSON.stringify({ email, name, password }) }, false),
  resendVerification: (email: string) =>
    request<{ sent: boolean }>(
      "/auth/resend-verification",
      { method: "POST", body: JSON.stringify({ email }) },
      false,
    ),
  verifyEmail: (token: string) =>
    request<{ ok: boolean; email: string }>(
      "/auth/verify-email",
      { method: "POST", body: JSON.stringify({ token }) },
      false,
    ),
  me: () => request<{ id: string; email: string; name: string; role: string }>("/auth/me"),
  logout: () => request<{ ok: boolean }>("/auth/logout", { method: "POST" }),
  forgotPassword: (email: string) =>
    request<{ ok: boolean }>(
      "/auth/forgot-password",
      { method: "POST", body: JSON.stringify({ email }) },
      false,
    ),
  resetPassword: (token: string, password: string) =>
    request<{ ok: boolean }>(
      "/auth/reset-password",
      { method: "POST", body: JSON.stringify({ token, password }) },
      false,
    ),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: boolean }>("/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
  wallet: () =>
    request<{
      balances: Array<{
        tier: string;
        kind: "COMBINED";
        balanceTokens: number;
        activeHolds: number;
        availableTokens: number;
        monthlyQuota: number;
        monthUsed: number;
      }>;
    }>("/me/wallet"),
  usageOverview: () => request<{ totals: unknown; byModel: unknown[]; byTier: unknown[] }>("/me/usage/overview"),
  usageDaily: (days = 30) =>
    request<
      Array<{ date: string; billedTokens: number; requests: number; regular: number; premium: number }>
    >(`/me/usage/daily?days=${days}`),
  usageExportUrl: () => `${BASE}/me/usage/export.csv`,
  usage: (page = 1) => request<{ items: unknown[]; total: number }>(`/me/usage?page=${page}`),
  packages: () => request<Array<{ id: string; label: string; tier: string; tokens: number; priceIdr: number }>>("/me/packages"),
  deposits: () => request<Array<unknown>>("/me/deposits"),
  createDeposit: (packageId: string) =>
    request("/me/deposits", { method: "POST", body: JSON.stringify({ packageId }) }),
  keys: () => request<Array<{ id: string; name: string; prefix: string; last4: string; status: string; createdAt: string }>>("/me/keys"),
  createKey: (name: string) =>
    request<{ id: string; key: string; last4: string }>("/me/keys", { method: "POST", body: JSON.stringify({ name }) }),
  rotateKey: (id: string) => request<{ key: string }>(`/me/keys/${id}/rotate`, { method: "POST" }),
  revokeKey: (id: string) => request(`/me/keys/${id}`, { method: "DELETE" }),
  suspendKey: (id: string, suspended: boolean) =>
    request(`/me/keys/${id}/suspend`, { method: "PUT", body: JSON.stringify({ suspended }) }),
  models: () => request<Array<{ id: string; provider: string; displayName: string; tier: string }>>("/me/models"),
  invoices: () =>
    request<
      Array<{
        id: string;
        number: string;
        label: string;
        tier: string;
        tokens: number;
        priceIdr: number;
        status: string;
        createdAt: string;
        paidAt: string | null;
      }>
    >("/me/invoices"),
  tickets: () =>
    request<
      Array<{
        id: string;
        subject: string;
        status: string;
        priority: string;
        createdAt: string;
        messageCount: number;
      }>
    >("/me/tickets"),
  ticket: (id: string) =>
    request<{
      id: string;
      subject: string;
      status: string;
      messages: Array<{ id: string; mine: boolean; body: string; createdAt: string }>;
    }>(`/me/tickets/${id}`),
  createTicket: (subject: string, message: string, priority = "NORMAL") =>
    request<{ id: string }>("/me/tickets", {
      method: "POST",
      body: JSON.stringify({ subject, message, priority }),
    }),
  replyTicket: (id: string, message: string) =>
    request(`/me/tickets/${id}/reply`, { method: "POST", body: JSON.stringify({ message }) }),

  // ── Admin ────────────────────────────────────────────────
  admin: {
    overview: () =>
      request<{
        customers: { total: number; active: number };
        revenue: { paidDeposits: number; grossIdr: number };
        models: { enabled: number };
        usage: { requests: number; billedTokens: number; promptTokens: number; completionTokens: number };
      }>("/admin/overview"),
    customers: (q = "", status = "", page = 1) =>
      request<{
        items: Array<{
          id: string;
          email: string;
          name: string;
          role: string;
          status: string;
          createdAt: string;
          balances: Array<{ tier: string; balanceTokens: number }>;
        }>;
        total: number;
      }>(`/admin/customers?q=${encodeURIComponent(q)}&status=${status}&page=${page}`),
    customer: (id: string) =>
      request<{
        id: string;
        email: string;
        name: string;
        status: string;
        emailVerified: boolean;
        balances: Array<{ tier: string; balanceTokens: number; monthlyQuota: number }>;
        apiKeys: Array<{ id: string; prefix: string; last4: string; name: string; status: string }>;
        hasMirrorKey: boolean;
      }>(`/admin/customers/${id}`),
    setCustomerStatus: (id: string, status: string) =>
      request(`/admin/customers/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
    createCustomer: (body: { email: string; name: string; password: string; apiKeyName?: string }) =>
      request<{
        id: string;
        email: string;
        name: string;
        role: string;
        status: string;
        emailVerified: boolean;
        apiKey: { id: string; key: string; last4: string } | null;
      }>("/admin/customers", { method: "POST", body: JSON.stringify(body) }),
    setQuota: (id: string, tier: string | undefined, monthlyQuota: number) =>
      request(`/admin/customers/${id}/quota`, {
        method: "PATCH",
        body: JSON.stringify({ ...(tier ? { tier } : {}), monthlyQuota }),
      }),
    provisionMirrorKey: (id: string) =>
      request<{ ok: boolean; nrKeyId: string }>(`/admin/customers/${id}/provision-key`, { method: "POST" }),
    resetAccess: (id: string) =>
      request<{ ok: boolean; nrKeyId: string }>(`/admin/customers/${id}/reset-access`, { method: "POST" }),
    deleteCustomer: (id: string) => request(`/admin/customers/${id}`, { method: "DELETE" }),
    refund: (id: string, tier: string, tokens: number, reason: string, operationId: string) =>
      request(`/admin/customers/${id}/refund`, {
        method: "POST",
        body: JSON.stringify({ tier, tokens, reason, operationId }),
      }),
    adjust: (id: string, tier: string, tokens: number, direction: "CREDIT" | "DEBIT", reason: string, operationId: string) =>
      request(`/admin/finance/customers/${id}/adjust`, {
        method: "POST",
        body: JSON.stringify({ tier, tokens, direction, reason, operationId }),
      }),
    ledger: (page = 1, filter: { tier?: string; type?: string; customerId?: string } = {}) => {
      const qs = new URLSearchParams({ page: String(page) });
      if (filter.tier) qs.set("tier", filter.tier);
      if (filter.type) qs.set("type", filter.type);
      if (filter.customerId) qs.set("customerId", filter.customerId);
      return request<{
        items: Array<{
          id: string;
          customerEmail: string;
          tier: string;
          type: string;
          tokens: number;
          balanceAfter: number;
          refType: string | null;
          actorType: string;
          reason: string | null;
          createdAt: string;
        }>;
        total: number;
      }>(`/admin/finance/ledger?${qs.toString()}`);
    },
    deposits: (page = 1, status = "") => {
      const qs = new URLSearchParams({ page: String(page) });
      if (status) qs.set("status", status);
      return request<{
        items: Array<{
          id: string;
          customerEmail: string;
          label: string;
          tier: string;
          priceIdr: number;
          tokens: number;
          status: string;
          createdAt: string;
          paidAt: string | null;
        }>;
        total: number;
        summary: { paidCount: number; paidIdr: number };
      }>(`/admin/finance/deposits?${qs.toString()}`);
    },
    packages: () =>
      request<Array<{ id: string; label: string; tier: string; tokens: number; priceIdr: number; active: boolean }>>(
        "/admin/packages",
      ),
    createPackage: (body: { tier: string; tokens: number; priceIdr: number; label: string; sortOrder?: number }) =>
      request("/admin/packages", { method: "POST", body: JSON.stringify(body) }),
    updatePackage: (id: string, body: Record<string, unknown>) =>
      request(`/admin/packages/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
    models: () =>
      request<{
        counts: { total: number; enabled: number; disabled: number; prunable: number };
        models: Array<{
          id: string;
          upstreamModelId: string;
          provider: string;
          displayName: string;
          tier: string;
          multiplier: number;
          enabled: boolean;
          disabledByAdmin: boolean;
        }>;
      }>("/admin/models"),
    syncModels: () =>
      request<{ synced: number; disabled: number }>("/admin/models/sync", { method: "POST" }),
    modelHealthStart: () =>
      request<HealthStatus>("/admin/models/health", { method: "POST" }),
    modelHealthStatus: () => request<HealthStatus>("/admin/models/health"),
    updateModel: (id: string, body: Record<string, unknown>) =>
      request(`/admin/models/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
    deleteModel: (id: string) => request(`/admin/models/${id}`, { method: "DELETE" }),
    pruneDisabledModels: () =>
      request<{ deleted: number }>("/admin/models/prune-disabled", { method: "POST" }),
    providers: () =>
      request<
        Array<{ id: string; kind: string; tier: string | null; status: string; configured: boolean }>
      >("/admin/providers"),
    providerSettings: () =>
      request<{
        baseUrl: string;
        mixedBaseUrls: boolean;
        routerAdminConfigured: boolean;
        configured: boolean;
        tiers: Array<{ tier: string; configured: boolean; status: string; keyHint: string | null }>;
      }>("/admin/providers/settings"),
    connectProvider: (body: {
      baseUrl: string;
      secret?: string;
      regularSecret?: string;
      premiumSecret?: string;
      routerAdminPassword?: string;
    }) =>
      request<{
        results: Array<{ tier: string; nodeId: string; connectionId: string }>;
        errors: Array<{ tier: string; error: string }>;
      }>("/admin/providers/connect", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    providerHealth: () =>
      request<{ ok: boolean; detail?: string }>("/admin/providers/health"),
    deleteProvider: (id: string) =>
      request<{ ok: boolean }>(`/admin/providers/${id}`, { method: "DELETE" }),
    upsertProvider: (kind: string, secret: string, tier?: string) =>
      request("/admin/providers", {
        method: "POST",
        body: JSON.stringify({ kind, secret, ...(tier ? { tier } : {}) }),
      }),
    registerProviders: () =>
      request<{
        results: Array<{ tier: string; nodeId: string; connectionId: string }>;
        errors: Array<{ tier: string; error: string }>;
      }>("/admin/providers/register", { method: "POST" }),
    backups: () =>
      request<{ dir: string; items: Array<{ name: string; sizeBytes: number; createdAt: string | null }> }>(
        "/admin/backups",
      ),
    runBackup: () => request<{ queued: boolean }>("/admin/backups/run", { method: "POST" }),
    upstreamQuota: () =>
      request<
        Array<{
          tier: string;
          balanceTokens: number;
          thresholdTokens: number;
          consumedSinceCheck: number;
          remainingTokens: number;
          exhausted: boolean;
          exhaustedAt: string | null;
          note: string | null;
          checkedAt: string;
        }>
      >("/admin/upstream-quota"),
    setUpstreamBalance: (body: {
      tier: string;
      balanceTokens: number;
      thresholdTokens?: number;
      note?: string;
    }) => request("/admin/upstream-quota", { method: "POST", body: JSON.stringify(body) }),
    recoverUpstream: (tier: string) =>
      request(`/admin/upstream-quota/${tier}/recover`, { method: "POST" }),
    reconciliation: () =>
      request<
        Array<{ id: string; startedAt: string; finishedAt: string | null; status: string; diffCount: number }>
      >("/admin/reconciliation"),
    support: () =>
      request<
        Array<{
          id: string;
          subject: string;
          status: string;
          priority: string;
          createdAt: string;
          messages: Array<{ id: string; authorId: string; body: string; createdAt: string }>;
        }>
      >("/admin/support"),
    supportDetail: (id: string) =>
      request<{
        id: string;
        subject: string;
        status: string;
        customer: { id: string; email: string; name: string };
        messages: Array<{ id: string; authorId: string; body: string; createdAt: string }>;
      }>(`/admin/support/${id}`),
    replySupport: (id: string, message: string) =>
      request(`/admin/support/${id}/reply`, { method: "POST", body: JSON.stringify({ message }) }),
    setTicketStatus: (id: string, status: string) =>
      request(`/admin/support/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
    audit: (page = 1, filter: { entity?: string; actorId?: string; action?: string; from?: string; to?: string } = {}) => {
      const qs = new URLSearchParams({ page: String(page) });
      if (filter.entity) qs.set("entity", filter.entity);
      if (filter.actorId) qs.set("actorId", filter.actorId);
      if (filter.action) qs.set("action", filter.action);
      if (filter.from) qs.set("from", filter.from);
      if (filter.to) qs.set("to", filter.to);
      return request<{
        items: Array<{
          id: string;
          actorType: string;
          actorId: string | null;
          action: string;
          entity: string;
          entityId: string | null;
          createdAt: string;
        }>;
        total: number;
      }>(`/admin/audit?${qs.toString()}`);
    },
  },
};

/**
 * Downloads an authenticated file and triggers a browser save. A plain <a>
 * cannot carry the bearer token, so fetch the bytes and use a blob URL.
 */
export async function downloadFile(path: string, filename: string): Promise<void> {
  const res = await api.authFetch(path);
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    const payload = text ? (JSON.parse(text) as { error?: { message?: string } }) : null;
    throw new ApiError(res.status, payload?.error?.message ?? `Unduhan gagal (${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
