/**
 * Builds a validated, typed configuration object from environment variables.
 * Fails fast on missing critical secrets in every environment.
 */
export interface AppConfig {
  nodeEnv: string;
  isProduction: boolean;
  databaseUrl: string;
  redisUrl: string;
  upstreamDriver: string;
  encryptionKey: string;
  apiPort: number;
  apiBaseUrl: string;
  consoleBaseUrl: string;
  docsBaseUrl: string;
  jwtAccessSecret: string;
  jwtRefreshSecret: string;
  jwtAccessTtl: number;
  jwtRefreshTtl: number;
  nineRouter: {
    baseUrl: string;
    cliToken?: string;
    machineIdSalt?: string;
    adminPassword?: string;
  };
  weizeRouter: {
    baseUrl: string;
    regularMasterKey?: string;
    premiumMasterKey?: string;
  };
  billing: {
    defaultMaxOutputTokens: number;
    reconciliationToleranceTokens: number;
  };
  tripay: {
    baseUrl: string;
    merchantCode?: string;
    apiKey?: string;
    privateKey?: string;
    callbackUrl: string;
  };
  brevo: {
    apiKey?: string;
    senderEmail: string;
    senderName: string;
  };
  emailVerification: {
    requireVerification: boolean;
    tokenTtlSeconds: number;
  };
  passwordReset: {
    tokenTtlSeconds: number;
  };
  http: {
    /** Comma-separated allowed CORS origins. Empty = reflect request origin in dev. */
    corsOrigins: string[];
    /** Trust the first proxy hop for client IP (set false when directly exposed). */
    trustProxy: boolean;
  };
  google: {
    enabled: boolean;
    clientId?: string;
    clientSecret?: string;
    redirectUri?: string;
  };
}

function req(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === "") {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

/**
 * Validate that an upstream base URL is http(s) and not a bare metadata/link-local
 * target. Upstream URLs are admin/env-configured (never customer input), so this
 * is defense-in-depth against accidental SSRF via misconfiguration.
 */
function validateUpstreamUrl(name: string, value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`Environment variable ${name} is not a valid URL: ${value}`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`${name} must use http/https, got ${url.protocol}`);
  }
  const blocked = ["169.254.169.254", "metadata.google.internal"];
  if (blocked.includes(url.hostname)) {
    throw new Error(`${name} points at a blocked metadata host: ${url.hostname}`);
  }
  return value;
}

function num(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) throw new Error(`Environment variable ${name} must be a number`);
  return parsed;
}

export function loadConfig(): AppConfig {
  const nodeEnv = process.env.NODE_ENV ?? "development";
  const isProduction = nodeEnv === "production";
  return {
    nodeEnv,
    isProduction,
    databaseUrl: req("DATABASE_URL"),
    redisUrl: req("REDIS_URL", "redis://localhost:6379"),
    upstreamDriver: process.env.UPSTREAM_DRIVER ?? "mock",
    // A stable key is required in every environment: a random per-process key
    // would make stored ciphertext (NineRouterKey/ProviderConfig) undecryptable
    // after restart and inconsistent between the api and worker processes.
    encryptionKey: req("ENCRYPTION_KEY"),
    apiPort: num("API_PORT", 3001),
    apiBaseUrl: process.env.API_BASE_URL ?? "http://localhost:3001",
    consoleBaseUrl: process.env.CONSOLE_BASE_URL ?? "http://localhost:3002",
    docsBaseUrl: process.env.DOCS_BASE_URL ?? "http://localhost:3003",
    // Required in all environments: a hardcoded fallback would let anyone forge
    // a token (including role=ADMIN) whenever NODE_ENV is not exactly "production".
    jwtAccessSecret: req("JWT_ACCESS_SECRET"),
    jwtRefreshSecret: req("JWT_REFRESH_SECRET"),
    jwtAccessTtl: num("JWT_ACCESS_TTL", 900),
    jwtRefreshTtl: num("JWT_REFRESH_TTL", 2_592_000),
    nineRouter: {
      baseUrl: validateUpstreamUrl(
        "NINEROUTER_BASE_URL",
        process.env.NINEROUTER_BASE_URL ?? "http://localhost:20128",
      ),
      cliToken: process.env.NINEROUTER_CLI_TOKEN || undefined,
      machineIdSalt: process.env.NINEROUTER_MACHINE_ID_SALT || undefined,
      adminPassword: process.env.NINEROUTER_ADMIN_PASSWORD || undefined,
    },
    weizeRouter: {
      baseUrl: validateUpstreamUrl(
        "WEIZEROUTER_BASE_URL",
        process.env.WEIZEROUTER_BASE_URL ?? "https://weizerouter.com",
      ),
      regularMasterKey: process.env.WEIZEROUTER_REGULAR_MASTER_KEY || undefined,
      premiumMasterKey: process.env.WEIZEROUTER_PREMIUM_MASTER_KEY || undefined,
    },
    billing: {
      defaultMaxOutputTokens: num("DEFAULT_MAX_OUTPUT_TOKENS", 1024),
      reconciliationToleranceTokens: num("RECONCILIATION_TOLERANCE_TOKENS", 0),
    },
    tripay: {
      // In production require an explicit base URL so real payments are never
      // silently routed to the sandbox; dev defaults to sandbox.
      baseUrl: isProduction
        ? req("TRIPAY_BASE_URL")
        : process.env.TRIPAY_BASE_URL ?? "https://tripay.co.id/api-sandbox",
      merchantCode: process.env.TRIPAY_MERCHANT_CODE || undefined,
      apiKey: process.env.TRIPAY_API_KEY || undefined,
      privateKey: process.env.TRIPAY_PRIVATE_KEY || undefined,
      callbackUrl: isProduction
        ? req("TRIPAY_CALLBACK_URL")
        : process.env.TRIPAY_CALLBACK_URL ?? "http://localhost:3001/webhooks/payment/tripay",
    },
    brevo: {
      apiKey: process.env.BREVO_API_KEY || undefined,
      senderEmail: process.env.BREVO_SENDER_EMAIL ?? "no-reply@pijarai.id",
      senderName: process.env.BREVO_SENDER_NAME ?? "PijarAI",
    },
    emailVerification: {
      // When true, login is blocked until the email is verified. Off by default
      // so local/dev flows are not blocked when Brevo is not configured.
      requireVerification:
        (process.env.EMAIL_REQUIRE_VERIFICATION ?? (isProduction ? "true" : "false")) === "true",
      tokenTtlSeconds: num("EMAIL_VERIFICATION_TTL", 24 * 3600),
    },
    passwordReset: {
      tokenTtlSeconds: num("PASSWORD_RESET_TTL", 3600),
    },
    http: {
      corsOrigins: (() => {
        const origins = (process.env.CORS_ORIGINS ?? "")
          .split(",")
          .map((o) => o.trim())
          .filter(Boolean);
        // Fail fast in production: an empty allow-list makes the API reflect any
        // origin with credentials, which is a misconfiguration we must not ship.
        if (isProduction && origins.length === 0) {
          throw new Error("CORS_ORIGINS must be set in production (comma-separated origins).");
        }
        return origins;
      })(),
      trustProxy: (process.env.TRUST_PROXY ?? "true") === "true",
    },
    google: {
      enabled: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
      clientId: process.env.GOOGLE_CLIENT_ID || undefined,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || undefined,
      redirectUri:
        process.env.GOOGLE_REDIRECT_URI ||
        `${process.env.API_BASE_URL ?? "http://localhost:3001"}/auth/google/callback`,
    },
  };
}
