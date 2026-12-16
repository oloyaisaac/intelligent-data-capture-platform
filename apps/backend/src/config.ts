import { z } from 'zod';

/**
 * Configuration is read from the environment, validated once at startup, and never read from
 * `process.env` anywhere else. A bad value must fail fast with an actionable message.
 */

const booleanish = z
  .union([z.boolean(), z.string()])
  .transform((value) =>
    typeof value === 'boolean' ? value : ['1', 'true', 'yes', 'on'].includes(value.toLowerCase()),
  );

const IntFromString = (defaultValue: number, min = 0, max = Number.MAX_SAFE_INTEGER) =>
  z.coerce.number().int().min(min).max(max).default(defaultValue);

const optionalNonEmpty = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.string().min(1).optional(),
);
const optionalEmail = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.string().email().optional(),
);
const optionalUid = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.coerce.number().int().min(1).max(65_535).optional(),
);

const ConfigShape = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: IntFromString(4000, 1, 65535),
  API_BASE_URL: z.string().url().default('http://localhost:4000/api/v1'),
  LOG_LEVEL: z.enum(['error', 'warn', 'info', 'debug']).default('info'),

  /** `sqlite` for local development and tests; `postgres` in production. */
  DB_DRIVER: z.enum(['sqlite', 'postgres']).default('sqlite'),
  SQLITE_PATH: z.string().default('./local-storage/idcp.db'),
  DATABASE_URL: z.string().optional(),
  DATABASE_POOL_SIZE: IntFromString(10, 1, 100),
  /** Dedicated unprivileged identity for connector subprocesses (required for production). */
  CONNECTOR_PROCESS_UID: optionalUid,
  CONNECTOR_PROCESS_GID: optionalUid,

  JWT_SECRET: z.string().min(16).default('local-development-secret-do-not-use-in-production'),
  /** MH-09: Separate secret for AES-256-GCM credential and MFA encryption at rest. */
  ENCRYPTION_KEY: z.string().min(16).default('local-encryption-secret-do-not-use-in-production'),
  /** Optional offline-signed marketplace catalogue and publisher public key (both required together). */
  MARKETPLACE_CATALOGUE_PATH: optionalNonEmpty,
  MARKETPLACE_PUBLIC_KEY_PATH: optionalNonEmpty,
  ACCESS_TOKEN_TTL_SECONDS: IntFromString(900, 60, 86_400),
  REFRESH_TOKEN_TTL_SECONDS: IntFromString(30 * 24 * 60 * 60, 60, 365 * 24 * 60 * 60),
  PAIRING_TOKEN_TTL_SECONDS: IntFromString(120, 30, 600),
  /** DEC-030: how long a password-reset link stays usable. */
  PASSWORD_RESET_TTL_SECONDS: IntFromString(60 * 60, 300, 24 * 60 * 60),
  /** SMTP is optional in development; production deployments should configure it for account mail. */
  MAIL_TRANSPORT: z.enum(['disabled', 'smtp']).default('disabled'),
  MAIL_FROM: optionalEmail,
  SMTP_HOST: optionalNonEmpty,
  SMTP_PORT: IntFromString(587, 1, 65535),
  SMTP_SECURE: booleanish.default(false),
  SMTP_USER: optionalNonEmpty,
  SMTP_PASSWORD: optionalNonEmpty,

  STORAGE_DRIVER: z.enum(['filesystem', 's3']).default('filesystem'),
  STORAGE_PATH: z.string().default('./local-storage/documents'),

  AI_PROVIDER: z.enum(['local', 'cloud']).default('local'),
  AI_LOCAL_ENGINE: z.enum(['tesseract']).default('tesseract'),
  TESSERACT_BIN: z.string().default('tesseract'),
  AI_CLOUD_ENDPOINT: z.string().url().optional(),
  AI_CLOUD_API_KEY: z.string().optional(),
  AI_CLOUD_MODEL: z.string().default('gpt-4o-mini'),
  AI_MAX_COST_MICROS_PER_DOC: IntFromString(0, 0),
  /** Durable per-document remote invocation limit, not a monetary spending cap. Zero disables calls. */
  AI_MAX_REMOTE_CALLS_PER_DOC: IntFromString(5, 0, 1000),
  /** Lifetime organisation-wide reservation cap since migration; not a monetary budget. */
  AI_MAX_REMOTE_CALLS_PER_ORG: IntFromString(10_000, 0, 10_000_000),
  AI_REVIEW_CONFIDENCE_THRESHOLD: z.coerce.number().min(0).max(1).default(0.85),

  MAX_UPLOAD_MB: IntFromString(20, 1, 200),
  MAX_REQUEST_MB: IntFromString(50, 1, 500),
  RATE_LIMIT_ENABLED: booleanish.default(true),
  RATE_LIMIT_AUTH_PER_15_MIN: IntFromString(5, 1, 10_000),
  RATE_LIMIT_UPLOAD_PER_MIN: IntFromString(60, 1, 100_000),

  APP_ORIGIN: z.string().default('http://localhost:5173'),
  /** Directory holding PRIVACY.md, TERMS.md, DPA.md … served by GET /api/v1/legal/:slug. */
  LEGAL_DIR: z.string().default('./legal'),
  CORS_ORIGINS: z.string().default(''),
  EXPORTS_TTL_SECONDS: IntFromString(7 * 24 * 60 * 60, 60),
  /** TEAM-001: how long an invitation link stays usable. */
  INVITATION_TTL_SECONDS: IntFromString(7 * 24 * 60 * 60, 300, 30 * 24 * 60 * 60),
  WORKER_ENABLED: booleanish.default(true),
  WORKER_POLL_INTERVAL_MS: IntFromString(500, 50, 60_000),
  /** Daily housekeeping: retention, expired exports, dead sessions (DEC-031). */
  MAINTENANCE_ENABLED: booleanish.default(true),
  MAINTENANCE_INTERVAL_MS: IntFromString(24 * 60 * 60 * 1000, 60_000),
  /**
   * Whether `X-Forwarded-For` may set the client IP (DEC-033).
   *
   * True is right behind the documented reverse proxy, which overwrites the header. It is wrong when
   * the API is reachable directly: a client could then forge the header and walk past per-IP rate
   * limits. Set `TRUST_PROXY=false` in that case.
   */
  TRUST_PROXY: booleanish.default(true),
});

const ConfigSchema = ConfigShape.superRefine((config, context) => {
  const hasUid = config.CONNECTOR_PROCESS_UID !== undefined;
  const hasGid = config.CONNECTOR_PROCESS_GID !== undefined;
  if (hasUid !== hasGid) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: [hasUid ? 'CONNECTOR_PROCESS_GID' : 'CONNECTOR_PROCESS_UID'],
      message: 'Connector subprocess UID and GID must be configured together.',
    });
  }
  if (config.NODE_ENV === 'production' && !hasUid) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['CONNECTOR_PROCESS_UID'],
      message: 'Production requires a dedicated connector subprocess UID and GID.',
    });
  }
  if (
    config.NODE_ENV === 'production' &&
    hasUid &&
    typeof process.getuid === 'function' &&
    config.CONNECTOR_PROCESS_UID === process.getuid()
  ) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['CONNECTOR_PROCESS_UID'],
      message: 'The connector subprocess UID must differ from the API process UID.',
    });
  }
  if (config.NODE_ENV === 'production' && typeof process.getuid !== 'function') {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['CONNECTOR_PROCESS_UID'],
      message: 'Production connector privilege separation requires a POSIX runtime.',
    });
  }
});

// npm supplies this optional value when starting via its scripts; it is not an operator setting.
export type Config = z.infer<typeof ConfigSchema> & { appVersion: string };

/**
 * Operator-configurable API settings. npm's package-version variable and the separate seed and
 * offline migration CLI settings are intentionally not part of this schema. The API keys are
 * compared with `.env.example` in test/config.test.ts.
 */
export const CONFIG_ENV_KEYS = Object.keys(ConfigShape.shape) as Array<
  keyof z.infer<typeof ConfigSchema>
>;

function describeIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `  ${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('\n');
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = ConfigSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid configuration:\n${describeIssues(parsed.error)}`);
  }
  const config = parsed.data;

  // Cross-field rules that zod cannot express cleanly.
  if (Boolean(config.MARKETPLACE_CATALOGUE_PATH) !== Boolean(config.MARKETPLACE_PUBLIC_KEY_PATH)) {
    throw new Error(
      'Invalid configuration:\n  MARKETPLACE_CATALOGUE_PATH and MARKETPLACE_PUBLIC_KEY_PATH must be set together',
    );
  }
  if (config.MAIL_TRANSPORT === 'smtp') {
    if (!config.SMTP_HOST || !config.MAIL_FROM) {
      throw new Error('Invalid configuration:\n  SMTP_HOST and MAIL_FROM are required for SMTP');
    }
    if (Boolean(config.SMTP_USER) !== Boolean(config.SMTP_PASSWORD)) {
      throw new Error('Invalid configuration:\n  SMTP_USER and SMTP_PASSWORD must be set together');
    }
    let origin: URL;
    try {
      origin = new URL(config.APP_ORIGIN);
    } catch {
      throw new Error('Invalid configuration:\n  APP_ORIGIN must be a valid HTTP(S) origin');
    }
    if (
      !['http:', 'https:'].includes(origin.protocol) ||
      (config.NODE_ENV === 'production' && origin.protocol !== 'https:') ||
      origin.username ||
      origin.password ||
      origin.pathname !== '/' ||
      origin.search ||
      origin.hash
    ) {
      throw new Error(
        'Invalid configuration:\n  APP_ORIGIN must be an HTTP(S) origin (HTTPS in production)',
      );
    }
  }
  if (config.DB_DRIVER === 'postgres' && !config.DATABASE_URL) {
    throw new Error('Invalid configuration:\n  DATABASE_URL: required when DB_DRIVER=postgres');
  }
  if (config.STORAGE_DRIVER === 's3') {
    throw new Error(
      'Invalid configuration:\n  STORAGE_DRIVER: the s3 adapter is not implemented yet (see PRD.json SEC-001/DEPLOYMENT.md); use filesystem locally',
    );
  }
  if (config.AI_PROVIDER === 'cloud') {
    if (!config.AI_CLOUD_ENDPOINT || !config.AI_CLOUD_API_KEY) {
      throw new Error(
        'Invalid configuration:\n  AI_CLOUD_ENDPOINT/AI_CLOUD_API_KEY: required when AI_PROVIDER=cloud',
      );
    }
    if (config.AI_MAX_COST_MICROS_PER_DOC <= 0) {
      throw new Error(
        'Invalid configuration:\n  AI_MAX_COST_MICROS_PER_DOC: set a cost warning threshold before enabling cloud AI (PRD.json Q-001)',
      );
    }
  }
  if (config.NODE_ENV === 'production') {
    if (config.JWT_SECRET === 'local-development-secret-do-not-use-in-production') {
      throw new Error('Invalid configuration:\n  JWT_SECRET: set a unique secret in production');
    }
    if (config.JWT_SECRET.length < 32) {
      throw new Error(
        'Invalid configuration:\n  JWT_SECRET: must be at least 32 characters in production',
      );
    }
    if (config.ENCRYPTION_KEY === 'local-encryption-secret-do-not-use-in-production') {
      throw new Error(
        'Invalid configuration:\n  ENCRYPTION_KEY: set a unique key in production (MH-09)',
      );
    }
    if (config.ENCRYPTION_KEY.length < 32) {
      throw new Error(
        'Invalid configuration:\n  ENCRYPTION_KEY: must be at least 32 characters in production (MH-09)',
      );
    }
    if (config.ENCRYPTION_KEY === config.JWT_SECRET) {
      throw new Error(
        'Invalid configuration:\n  ENCRYPTION_KEY: must be distinct from JWT_SECRET in production (MH-09)',
      );
    }
    if (!config.CORS_ORIGINS) {
      throw new Error('Invalid configuration:\n  CORS_ORIGINS: required in production');
    }
  }
  return { ...config, appVersion: env.npm_package_version ?? '0.1.0' };
}

/** Seed-only settings: do not expose demo credentials to the running API's service graph. */
export function loadSeedConfig(env: NodeJS.ProcessEnv = process.env): {
  config: Config;
  email: string;
  password: string;
} {
  return {
    config: loadConfig(env),
    email: env.SEED_EMAIL ?? 'owner@example.com',
    password: env.SEED_PASSWORD ?? 'demo-password-change-me',
  };
}

/** Migration secrets are only loaded by the offline CLI, not retained in the API config. */
export function loadEncryptionMigrationConfig(env: NodeJS.ProcessEnv = process.env): {
  config: Config;
  sourceSecret: string;
} {
  const config = loadConfig(env);
  if (
    !env.JWT_SECRET ||
    !env.ENCRYPTION_KEY ||
    config.ENCRYPTION_KEY.length < 32 ||
    config.ENCRYPTION_KEY === 'local-encryption-secret-do-not-use-in-production' ||
    config.JWT_SECRET === config.ENCRYPTION_KEY
  ) {
    throw new Error(
      'Explicit, distinct JWT_SECRET and a non-default ENCRYPTION_KEY of at least 32 characters are required.',
    );
  }
  const sourceSecret = env.ENCRYPTION_MIGRATION_SOURCE_KEY || config.JWT_SECRET;
  if (sourceSecret.length < 16 || sourceSecret === config.ENCRYPTION_KEY) {
    throw new Error('The source key must have at least 16 characters and differ from the target.');
  }
  return { config, sourceSecret };
}

export function corsOrigins(config: Config): string[] {
  return config.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}
