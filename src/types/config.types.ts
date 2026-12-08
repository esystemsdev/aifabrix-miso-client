import type { ManagedIdentityOptions } from "../bootstrap/types";

/**
 * Configuration types for MisoClient
 */

/**
 * Redis configuration for caching.
 */
export interface RedisConfig {
  host: string;
  port: number;
  password?: string;
  db?: number;
  keyPrefix?: string;
}

/**
 * Authentication method types
 */
export type AuthMethod =
  "bearer" | "client-token" | "client-credentials" | "api-key";

/**
 * Supported general log levels across SDK public APIs.
 */
export const LOG_LEVELS = ["debug", "info", "warn", "error"] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

/**
 * Authentication strategy configuration
 * Defines which authentication methods to try and in what order
 */
export interface AuthStrategy {
  /**
   * Array of authentication methods in priority order
   * Methods are tried in sequence until one succeeds
   */
  methods: AuthMethod[];

  /**
   * Optional bearer token for bearer authentication
   * Required if 'bearer' is in methods array
   */
  bearerToken?: string;

  /**
   * Optional API key for api-key authentication
   * Required if 'api-key' is in methods array
   */
  apiKey?: string;
}

/**
 * MisoClient configuration.
 */
export interface MisoClientConfig {
  // REQUIRED: clientId is always required
  clientId: string;

  // URL Configuration: At least one URL must be provided.
  //
  // All controller URL fields are **full** URLs. They may include a
  // virtual-directory path (e.g. "https://domain.com/miso"). API paths are
  // joined to these roots with the single `joinApiRoot` helper.
  //
  // **Optional `controllerBasePath`:** compatibility when the URL field is an
  // origin only (e.g. "https://domain.com") and the virtual directory is
  // supplied separately (e.g. "/miso"). Prefer a single full URL when
  // possible; {@link mergeRootUrlWithBasePath} merges without double-prefix
  // when the path is already present (plan §1, §7).
  //
  // controllerUrl is optional but recommended for backward compatibility.
  // If not provided, controllerPublicUrl (browser) or controllerPrivateUrl
  // (server) must be provided. In the **browser**, may be a path-only root
  // (e.g. `"/miso"`) when same-origin; server-side must be a full URL.
  controllerUrl?: string; // Optional: Fallback URL for both environments
  clientSecret?: string; // Optional if using clientToken pattern
  /** Opt in to private_key_jwt Keycloak authentication; legacy remains the default. */
  managedIdentity?: boolean;
  managedIdentityOptions?: ManagedIdentityOptions;
  /** This receiver's application key; never inferred from an incoming token. */
  applicationKey?: string;

  // Optional: Public URL for browser/Vite environments (accessible from
  // internet). Full URL, may include a virtual-directory path. In the **browser**
  // only, may instead be a **path-only** same-origin root (e.g. `"/miso"`), resolved
  // with `window.location.origin`. Falls back to controllerUrl when not provided.
  controllerPublicUrl?: string;

  // Optional: Private URL for server environments (internal network access).
  // Must be a **full** http(s) URL (path-only roots are not supported server-side).
  // May include a virtual-directory path. Falls back to controllerUrl when not provided.
  controllerPrivateUrl?: string;

  /**
   * Optional virtual-directory path when `controllerUrl` / `controllerPublicUrl`
   * / `controllerPrivateUrl` is an **origin-only** URL (no pathname). Same
   * merge rules as DataClient `basePath` (plan §1, §7): ignored when the
   * resolved URL already contains this path; never applied twice.
   *
   * @example
   * `controllerPublicUrl: "https://domain.com"` + `controllerBasePath: "/miso"`
   * → effective root `https://domain.com/miso`.
   */
  controllerBasePath?: string;

  // Optional: Pre-obtained client token (for browser usage - avoids exposing clientSecret)
  clientToken?: string;

  // Optional: Client token expiration time
  clientTokenExpiresAt?: Date | string;

  // Optional: Callback to refresh client token when expired (for browser usage)
  onClientTokenRefresh?: () => Promise<{ token: string; expiresIn: number }>;

  // Optional: Redis for caching
  redis?: RedisConfig;

  // Optional: Logging
  logLevel?: LogLevel;

  // Optional: HTTP request timeout in milliseconds (default: 30000)
  timeout?: number;

  // Optional: API key for testing (bypasses OAuth2 authentication)
  apiKey?: string;

  // Optional: Cache configuration
  cache?: {
    roleTTL?: number; // Default 15 minutes
    permissionTTL?: number; // Default 15 minutes
    tokenValidationTTL?: number; // Max TTL (default 900s / 15 minutes)
    minValidationTTL?: number; // Min TTL (default 60s) - used for smart TTL calculation
    userTTL?: number; // Default 300s (5 minutes) - user info cache TTL
    /** Encryption encrypt/decrypt response cache TTL in seconds; 0 = disabled; default 300 when not set */
    encryptionCacheTTL?: number;
  };

  // Optional: Sensitive fields configuration file path
  sensitiveFieldsConfig?: string;

  // Optional: Audit logging configuration
  audit?: AuditConfig;

  // Optional: Emit log events instead of sending via HTTP/Redis
  // When true, LoggerService will emit events via EventEmitter that can be listened to
  // Useful for direct SDK embedding in your own application to save logs directly to DB
  emitEvents?: boolean; // Default: false (maintains backward compatibility)

  // Optional: Default authentication strategy
  // If not specified, defaults to ['bearer', 'client-token']
  authStrategy?: AuthStrategy;

  // Optional: Client token endpoint URI (default: '/api/v1/auth/token')
  clientTokenUri?: string;

  // Optional: Allowed origins for CORS validation
  allowedOrigins?: string[];

  // Optional: Keycloak configuration for local token validation
  keycloak?: {
    authServerUrl: string; // Keep for backward compatibility (fallback)
    authServerPrivateUrl?: string; // For server-side JWKS fetching (internal network)
    authServerPublicUrl?: string; // For browser-side and issuer validation (public network)
    realm: string;
    clientId?: string;
    clientSecret?: string;
    verifyAudience?: boolean;
  };

  // Optional: Enable/disable response structure validation
  // When enabled, validates that API responses match expected structure
  // Default: true in development (NODE_ENV !== 'production'), false in production
  validateResponses?: boolean;

  // Optional: Encryption key for security parameter operations
  // Required if using client.encryption.encrypt() or decrypt()
  // Loaded from ENCRYPTION_KEY environment variable
  encryptionKey?: string;
}

/**
 * Audit logging configuration.
 */
export interface AuditConfig {
  enabled?: boolean; // Enable/disable audit logging (default: true)
  level?: "minimal" | "standard" | "detailed" | "full"; // Audit detail level (default: 'detailed')
  maxResponseSize?: number; // Truncate responses larger than this (default: 10000)
  maxMaskingSize?: number; // Skip masking for objects larger than this (default: 50000)
  batchSize?: number; // Batch size for queued logs (default: 10)
  batchInterval?: number; // Flush interval in ms (default: 100)
  skipEndpoints?: string[]; // Endpoints to skip audit logging
}

/**
 * User information returned by the controller.
 */
export interface UserInfo {
  id: string;
  username: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  roles?: string[];
}

/**
 * Authentication result.
 */
export interface AuthResult {
  authenticated: boolean;
  user?: UserInfo;
  error?: string;
}

/**
 * Log entry structure for logging and audit.
 */
export interface LogEntry {
  timestamp: string;
  level: LogLevel | "audit";
  environment: string;
  application: string;
  applicationId: string;
  userId?: string;
  message: string;
  context?: Record<string, unknown>;

  // ISO 27001 Security Metadata (auto-extracted)
  ipAddress?: string;
  userAgent?: string;
  referer?: string;
  hostname?: string;
  requestId?: string;
  sessionId?: string;
  correlationId?: string;
  stackTrace?: string;

  // Indexed context fields (top-level for fast queries)
  sourceId?: string;
  sourceDisplayName?: string;
  externalSystemId?: string;
  externalSystemDisplayName?: string;
  recordId?: string;
  recordDisplayName?: string;

  // Credential context (optional)
  credentialId?: string;
  credentialType?: string;

  // Request/Response metrics
  requestSize?: number;
  responseSize?: number;
  durationMs?: number;

  // Error classification
  errorCategory?: string;
  httpStatusCategory?: string;
}

/**
 * Role lookup result.
 */
export interface RoleResult {
  userId: string;
  roles: string[];
  environment: string;
  application: string;
}

/**
 * Permission lookup result.
 */
export interface PermissionResult {
  userId: string;
  permissions: string[];
  environment: string;
  application: string;
}

/**
 * Client token response from controller.
 */
export interface ClientTokenResponse {
  success: boolean;
  // Support both nested (new) and flat (old) response formats
  data?: {
    token: string;
    expiresIn: number;
    expiresAt: string; // ISO date string
  };
  token?: string; // For backward compatibility with flat format
  expiresIn?: number;
  expiresAt?: string; // ISO date string
  timestamp?: string;
}

/**
 * Login response containing login URL and state.
 */
export interface LoginResponse {
  success: boolean;
  data: {
    loginUrl: string;
    state: string;
  };
  timestamp: string;
}

/**
 * Logout response.
 */
export interface LogoutResponse {
  success: boolean;
  message: string;
  timestamp: string;
}

/**
 * Refresh token response.
 */
export interface RefreshTokenResponse {
  success: boolean;
  accessToken: string;
  refreshToken?: string;
  expiresIn: number;
  expiresAt?: string; // ISO date string
  timestamp?: string;
}

/**
 * RFC 7807-style structured error response.
 */
export interface ErrorResponse {
  /** Controller error code, preserved after sanitization. */
  code?: string;
  /** Safe response-body correlation, falling back to response headers. */
  correlationId?: string;
  /** Safe controller explanation. */
  detail?: string;
  /** Controller-disclosed identity only; never inferred from local credentials. */
  clientIdentity?: Record<string, unknown> | string;

  errors: string[];
  type: string;
  title: string;
  statusCode: number;
  instance?: string;
  /** Authentication method that was attempted and failed (401 errors only). */
  authMethod?: AuthMethod | null;
}

/**
 * Type guard to check if data matches ErrorResponse structure
 */
export function isErrorResponse(data: unknown): data is ErrorResponse {
  if (!data || typeof data !== "object") {
    return false;
  }

  const obj = data as Record<string, unknown>;

  // Check required fields
  if (
    !Array.isArray(obj.errors) ||
    !obj.errors.every((e) => typeof e === "string")
  ) {
    return false;
  }

  if (typeof obj.type !== "string" || typeof obj.title !== "string") {
    return false;
  }

  // Check statusCode (camelCase only)
  if (typeof obj.statusCode !== "number") {
    return false;
  }

  // instance is optional
  if (obj.instance !== undefined && typeof obj.instance !== "string") {
    return false;
  }

  return true;
}
