/**
 * Type definitions for DataClient browser wrapper
 */

import { MisoClientConfig } from "./config.types";

// Re-export MisoClientConfig for convenience
export type { MisoClientConfig };

/**
 * ISO 27001 audit logging configuration
 */
export interface AuditConfig {
  /**
   * Audit detail level
   * - minimal: Only method, URL, status, duration, userId
   * - standard: Includes headers and bodies (masked)
   * - detailed: Includes sizes and more metadata
   * - full: Complete audit trail with all details
   */
  level?: "minimal" | "standard" | "detailed" | "full";

  /**
   * Batch size for queued audit logs (default: 10)
   */
  batchSize?: number;

  /**
   * Maximum response size to include in audit logs (default: 10000)
   */
  maxResponseSize?: number;

  /**
   * Maximum size before skipping masking (default: 50000)
   */
  maxMaskingSize?: number;

  /**
   * Endpoints to skip audit logging (e.g., ['/health', '/metrics'])
   */
  skipEndpoints?: string[];

  /**
   * Enable/disable audit logging (default: true)
   */
  enabled?: boolean;
}

/**
 * Cache configuration
 */
export interface CacheConfig {
  /**
   * Default TTL in seconds (default: 300 = 5 minutes)
   */
  defaultTTL?: number;

  /**
   * Maximum cache size in entries (default: 100)
   */
  maxSize?: number;

  /**
   * Enable cache (default: true)
   */
  enabled?: boolean;
}

/**
 * Retry configuration
 */
export interface RetryConfig {
  /**
   * Maximum number of retries (default: 3)
   */
  maxRetries?: number;

  /**
   * Base delay in milliseconds for exponential backoff (default: 1000)
   */
  baseDelay?: number;

  /**
   * Maximum delay in milliseconds (default: 10000)
   */
  maxDelay?: number;

  /**
   * Enable retry logic (default: true)
   */
  enabled?: boolean;
}

/**
 * User session token payload returned by refresh/restore callbacks.
 */
export interface UserSessionTokenResult {
  token: string;
  expiresIn?: number;
  expiresAt?: string;
}

export type BrowserSessionRecoveryTrigger =
  "periodic" | "visibilitychange" | "online" | "unauthorized" | "manual";

export type BrowserSessionRecoveryOutcome =
  "recovered" | "coalesced" | "suppressed" | "failed";

export type BrowserSessionRecoveryReason =
  | "disabled"
  | "disposed"
  | "failure-backoff"
  | "unauthorized"
  | "network"
  | "rate-limited"
  | "server"
  | "invalid"
  | "unexpected";

export interface BrowserSessionRecoveryResult {
  trigger: BrowserSessionRecoveryTrigger;
  outcome: BrowserSessionRecoveryOutcome;
  attempted: boolean;
  recovered: boolean;
  reason?: BrowserSessionRecoveryReason;
}

export type BrowserSessionCallbackFailureReason =
  | "unauthorized"
  | "network"
  | "rate-limited"
  | "server"
  | "invalid"
  | "unexpected";

export type BrowserSessionRecoveredAuth =
  | { kind: "bearer"; session: UserSessionTokenResult }
  | { kind: "cookie"; expiresIn?: number; expiresAt?: string };

export type BrowserSessionCallbackResult =
  | { ok: true; auth: BrowserSessionRecoveredAuth }
  | {
      ok: false;
      reason: BrowserSessionCallbackFailureReason;
      status?: number;
      retryAfterMs?: number;
    };

export interface BrowserSessionLifecycleConfig {
  restore: () => Promise<BrowserSessionCallbackResult>;
  refresh?: () => Promise<BrowserSessionCallbackResult>;
  clearCachedAuthState?: () => Promise<void> | void;
  periodicRefreshIntervalMs?: number;
}

/**
 * DataClient configuration
 */
export interface DataClientConfig {
  /**
   * Base URL for API requests (full URL; may include a virtual-directory path).
   */
  baseUrl: string;

  /**
   * Optional virtual-directory path when `baseUrl` is origin-only (no pathname),
   * e.g. `baseUrl: "https://domain.com"` + `basePath: "/data"` → effective
   * `https://domain.com/data`. Ignored when `baseUrl` already contains this
   * path (no double-prefix; plan §1, §7). Prefer a single full `baseUrl` when
   * the host can supply it.
   */
  basePath?: string;

  /**
   * MisoClient configuration (required for authentication and audit logging)
   */
  misoConfig: Omit<
    MisoClientConfig,
    "managedIdentity" | "managedIdentityOptions"
  >;

  /**
   * Legacy browser token key aliases retained for compatibility cleanup behavior.
   * Active browser auth runtime no longer depends on localStorage user-token sourcing.
   */
  tokenKeys?: string[];

  /**
   * Login redirect URL (default: '/login')
   */
  loginUrl?: string;

  /**
   * Logout redirect URL (default: falls back to loginUrl or '/login')
   */
  logoutUrl?: string;

  /**
   * Cache configuration
   */
  cache?: CacheConfig;

  /**
   * Retry configuration
   */
  retry?: RetryConfig;

  /**
   * ISO 27001 audit logging configuration
   */
  audit?: AuditConfig;

  /**
   * Default request timeout in milliseconds (default: 30000)
   */
  timeout?: number;

  /**
   * Default headers to include in all requests
   */
  defaultHeaders?: Record<string, string>;

  /**
   * Browser-session recovery callbacks and scheduling policy.
   * When omitted, no recovery timer or browser lifecycle listener is installed.
   */
  browserSession?: BrowserSessionLifecycleConfig;
}

/**
 * Extended RequestInit with DataClient-specific options.
 * Omit RequestInit's 'cache' so we can use our own cache options object.
 */
export interface ApiRequestOptions extends Omit<RequestInit, "cache"> {
  /**
   * Skip authentication for this request
   */
  skipAuth?: boolean;

  /**
   * Override retry count for this request
   */
  retries?: number;

  /**
   * AbortController signal for cancellation
   */
  signal?: AbortSignal;

  /**
   * Request timeout in milliseconds
   */
  timeout?: number;

  /**
   * Cache options (DataClient-specific; overrides RequestInit.cache)
   */
  cache?: {
    /**
     * Enable caching for this request (default: true for GET requests)
     */
    enabled?: boolean;

    /**
     * Cache TTL in seconds
     */
    ttl?: number;

    /**
     * Cache key (auto-generated if not provided)
     */
    key?: string;
  };

  /**
   * Skip audit logging for this request
   */
  skipAudit?: boolean;
}

/**
 * Request interceptor function
 */
export type RequestInterceptor = (
  url: string,
  options: ApiRequestOptions,
) => Promise<ApiRequestOptions> | ApiRequestOptions;

/**
 * Response interceptor function
 */
export type ResponseInterceptor = <T>(
  response: Response,
  data: T,
) => Promise<T> | T;

/**
 * Error interceptor function
 */
export type ErrorInterceptor = (
  error: Error,
  response?: Response,
) => Promise<Error> | Error;

/**
 * Interceptor configuration
 */
export interface InterceptorConfig {
  /**
   * Request interceptor
   */
  onRequest?: RequestInterceptor;

  /**
   * Response interceptor
   */
  onResponse?: ResponseInterceptor;

  /**
   * Error interceptor
   */
  onError?: ErrorInterceptor;
}

/**
 * Request metrics structure
 */
export interface RequestMetrics {
  /**
   * Total number of requests
   */
  totalRequests: number;

  /**
   * Total number of failed requests
   */
  totalFailures: number;

  /**
   * Average response time in milliseconds
   */
  averageResponseTime: number;

  /**
   * Response time distribution (in milliseconds)
   */
  responseTimeDistribution: {
    min: number;
    max: number;
    p50: number;
    p95: number;
    p99: number;
  };

  /**
   * Error rate (0-1)
   */
  errorRate: number;

  /**
   * Cache hit rate (0-1)
   */
  cacheHitRate: number;
}

/**
 * Cache entry structure
 */
export interface CacheEntry {
  /**
   * Cached data
   */
  data: unknown;

  /**
   * Expiration timestamp
   */
  expiresAt: number;

  /**
   * Cache key
   */
  key: string;
}

/**
 * Base API error class
 */
export class ApiError extends Error {
  public readonly statusCode?: number;
  public readonly response?: Response;
  public readonly originalError?: Error;

  constructor(
    message: string,
    statusCode?: number,
    response?: Response,
    originalError?: Error,
  ) {
    super(message);
    this.name = "ApiError";
    this.statusCode = statusCode;
    this.response = response;
    this.originalError = originalError;

    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, ApiError);
    }
  }
}

/**
 * Network error (connection failures, CORS, etc.)
 */
export class NetworkError extends ApiError {
  constructor(message: string, originalError?: Error) {
    super(message, 0, undefined, originalError);
    this.name = "NetworkError";
  }
}

/**
 * Timeout error
 */
export class TimeoutError extends ApiError {
  constructor(message: string, _timeout: number) {
    super(message, 408);
    this.name = "TimeoutError";
  }
}

/**
 * Authentication error (401 Unauthorized)
 */
export class AuthenticationError extends ApiError {
  constructor(message: string, response?: Response) {
    super(message, 401, response);
    this.name = "AuthenticationError";
  }
}
