import { createHash } from "node:crypto";

/**
 * 9Router admin authentication strategies.
 *
 * IMPORTANT (verified from 9Router source, `src/shared/utils/machineId.js`):
 * the `x-9r-cli-token` is NOT derived from `MACHINE_ID_SALT` alone. It is:
 *
 *   sha256(rawMachineId + "9r-cli-auth" + cliSecret).slice(0, 16)
 *
 * where `rawMachineId` is persisted at `$DATA_DIR/machine-id` and `cliSecret`
 * is a random 32-byte hex string persisted at `$DATA_DIR/auth/cli-secret` on
 * the 9Router instance. PijarAI therefore cannot recompute the CLI token from
 * configuration unless it is given those files' contents.
 *
 * Practical strategy:
 *  1. If `cliToken` is supplied explicitly (read from the 9Router data volume),
 *     use the `x-9r-cli-token` header — cheap, no refresh.
 *  2. Otherwise fall back to password login via `POST /api/auth/login`, which
 *     sets an `auth_token` cookie (HS256, 24h). Cache and refresh every 24h.
 */

export interface NineRouterAuthOptions {
  baseUrl: string;
  /** Explicit CLI token (from the 9Router data volume). Preferred when present. */
  cliToken?: string;
  /** Admin password used for cookie login fallback. */
  adminPassword?: string;
  /** Optional fetch implementation (injectable for tests). */
  fetchImpl?: typeof fetch;
}

export interface AuthHeaders {
  [header: string]: string;
}

interface CachedSession {
  cookie: string;
  expiresAt: number;
}

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
/** Refresh a little early to avoid racing the 24h expiry. */
const SESSION_REFRESH_SKEW_MS = 5 * 60 * 1000;

export class NineRouterAuth {
  private readonly baseUrl: string;
  private readonly cliToken?: string;
  private readonly adminPassword?: string;
  private readonly fetchImpl: typeof fetch;
  private session: CachedSession | null = null;

  constructor(options: NineRouterAuthOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.cliToken = options.cliToken;
    this.adminPassword = options.adminPassword;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  /** True when the CLI-token strategy is configured. */
  get usesCliToken(): boolean {
    return Boolean(this.cliToken);
  }

  /**
   * Compute a CLI token from raw machine id + salt + cli secret. Exposed so
   * operators who mount the 9Router data volume can derive it in-process.
   */
  static computeCliToken(rawMachineId: string, cliSecret: string, salt = "9r-cli-auth"): string {
    return createHash("sha256")
      .update(rawMachineId + salt + cliSecret)
      .digest("hex")
      .substring(0, 16);
  }

  /** Returns headers suitable for an authenticated admin request. */
  async getAuthHeaders(): Promise<AuthHeaders> {
    if (this.cliToken) {
      return { "x-9r-cli-token": this.cliToken };
    }
    const cookie = await this.getSessionCookie();
    return cookie ? { cookie } : {};
  }

  /** Login via password and cache the resulting `auth_token` cookie. */
  async getSessionCookie(forceRefresh = false): Promise<string | null> {
    if (!forceRefresh && this.session && Date.now() < this.session.expiresAt - SESSION_REFRESH_SKEW_MS) {
      return this.session.cookie;
    }
    if (!this.adminPassword) {
      throw new Error(
        "9Router admin auth not configured: provide cliToken or adminPassword",
      );
    }
    const response = await this.fetchImpl(`${this.baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password: this.adminPassword }),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(`9Router login failed (${response.status}): ${text.slice(0, 200)}`);
    }

    const setCookie = response.headers.get("set-cookie") ?? "";
    const authCookie = extractCookie(setCookie, "auth_token");
    if (!authCookie) {
      throw new Error("9Router login succeeded but no auth_token cookie was returned");
    }
    this.session = { cookie: authCookie, expiresAt: Date.now() + SESSION_TTL_MS };
    return authCookie;
  }

  /** Invalidate the cached session (call on a 401). */
  invalidate(): void {
    this.session = null;
  }
}

function extractCookie(setCookieHeader: string, name: string): string | null {
  if (!setCookieHeader) return null;
  // set-cookie may contain multiple cookies; pick the matching one.
  const parts = setCookieHeader.split(/,(?=\s*[^;=]+=)/);
  for (const part of parts) {
    const pair = part.trim().split(";")[0]?.trim() ?? "";
    if (pair.startsWith(`${name}=`)) return pair;
  }
  return null;
}
