/**
 * Internal HTTP client utility for controller communication
 * This is the base HTTP client without audit/debug logging
 *
 * Requests are routed by target origin (see `RequestTarget`): controller
 * targets carry the client token (and the managed origin pin); external
 * targets travel on a plain transport that carries no SDK credential.
 */

import axios, {
  AxiosInstance,
  AxiosRequestConfig,
  AxiosResponse,
  AxiosError,
  InternalAxiosRequestConfig,
} from "axios";
import { MisoClientConfig, AuthStrategy } from "../types/config.types";
import { getRuntimeGuard } from "./runtime-guard";
import { createDiagnosticSanitizer } from "./diagnostic-sanitizer";
import {
  executeAuthStrategy,
  buildAuthStrategyConfig,
  managedStrategyConfig,
  markOrdinaryAuthFailure,
} from "./auth-strategy-request";
import { resolveControllerUrl } from "./controller-url-resolver";
import { normalizeRootUrl } from "./url-join";
import { validateHttpResponse } from "./http-response-validator";
import { createMisoClientError, isAxiosError } from "./http-error-handler";
import {
  TokenState,
  isTokenValid,
  fetchClientToken,
  refreshClientTokenFromCallback,
} from "./client-token-manager";
import { LoggerContextStorage } from "../services/logger/logger-context-storage";
import { RequestTarget, createExternalTransport } from "./request-target";
import {
  getManagedIdentity,
  isManagedRequest,
  prepareManagedRequest,
} from "./managed-identity";

export class InternalHttpClient {
  private axios: AxiosInstance;
  private external: AxiosInstance;
  private readonly target: RequestTarget;
  public readonly config: MisoClientConfig;
  private tokenState: TokenState = { token: null, expiresAt: null };
  private tokenRefreshPromise: Promise<string> | null = null;
  private loggerContextStorage = LoggerContextStorage.getInstance();

  constructor(config: MisoClientConfig) {
    this.config = config;
    const managed = getManagedIdentity(config);
    this.target = new RequestTarget(
      managed ? { ...config, controllerUrl: managed.receiver.href } : config,
    );
    if (!managed) this.initializeTokenFromConfig(config);
    this.axios = this.createAxiosInstance(config);
    this.external = createExternalTransport(config.timeout ?? 30000);
    this.setupInterceptors();
  }

  /** Controller targets use the token-bearing instance; everything else the plain one. */
  private transportFor(
    url: string,
    config?: AxiosRequestConfig,
  ): AxiosInstance {
    return this.target.isController(url, config?.baseURL)
      ? this.axios
      : this.external;
  }

  private initializeTokenFromConfig(config: MisoClientConfig): void {
    if (config.clientToken) {
      this.tokenState.token = config.clientToken;
      if (config.clientTokenExpiresAt) {
        this.tokenState.expiresAt =
          typeof config.clientTokenExpiresAt === "string"
            ? new Date(config.clientTokenExpiresAt)
            : config.clientTokenExpiresAt;
      }
    }
  }

  private createAxiosInstance(config: MisoClientConfig): AxiosInstance {
    const controllerUrl = normalizeRootUrl(resolveControllerUrl(config));
    const isHttps = controllerUrl.startsWith("https://");
    let httpAgent: import("http").Agent | undefined;
    let httpsAgent: import("https").Agent | undefined;

    const requestTimeout = config.timeout ?? 30000;
    // Force IPv4 and set connection timeout (Node.js only)
    if (typeof (globalThis as { window?: unknown }).window === "undefined") {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const http = require("http");
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const https = require("https");
      const agentOpts = {
        family: 4,
        timeout: requestTimeout,
        keepAlive: false,
      };
      httpAgent = !isHttps ? new http.Agent(agentOpts) : undefined;
      httpsAgent = isHttps ? new https.Agent(agentOpts) : undefined;
    }

    return axios.create({
      baseURL: controllerUrl,
      timeout: requestTimeout,
      httpAgent,
      httpsAgent,
      headers: { "Content-Type": "application/json" },
    });
  }

  private setupInterceptors(): void {
    this.axios.interceptors.request.use(
      async (config: InternalAxiosRequestConfig) => {
        config.headers = config.headers || {};
        this.attachTraceHeaders(config);
        if (await this.prepareManagedTransport(config)) return config;
        const guard = getRuntimeGuard(this.config);
        if (guard) {
          guard.prepare?.(config);
          const token = await guard.token();
          if (token) config.headers["x-client-token"] = token;
        }
        for (const name of Object.keys(config.headers)) {
          if (["x-client-id", "x-client-secret"].includes(name.toLowerCase()))
            delete config.headers[name];
        }
        if (
          !config.headers["x-client-token"] &&
          !config.headers["x-client-id"]
        ) {
          const token = await this.getClientToken();
          if (token) {
            config.headers["x-client-token"] = token;
          } else {
            // eslint-disable-next-line no-console -- Operational warning for missing client token configuration
            console.warn(
              "Client token is not available. Ensure clientSecret or onClientTokenRefresh is configured.",
            );
          }
        }
        return config;
      },
      (error: AxiosError) => Promise.reject(error),
    );

    this.axios.interceptors.response.use(
      (response: AxiosResponse) => response,
      async (error: AxiosError) => {
        if (error.response?.status === 401 && isManagedRequest(error.config)) {
          getManagedIdentity(this.config)?.clear(
            error.config?.headers.get("Authorization"),
          );
        }
        if (error.response) {
          await getRuntimeGuard(this.config)?.response?.(
            error.response.status,
            error.response.data,
            error.config?.headers?.["x-client-token"],
          );
        }
        if (error.response?.status === 401) {
          this.handle401Error(error);
        }
        return Promise.reject(error);
      },
    );
  }

  private async prepareManagedTransport(
    config: InternalAxiosRequestConfig,
  ): Promise<boolean> {
    const managed = getManagedIdentity(this.config);
    if (!managed) return false;
    getRuntimeGuard(this.config)?.prepare?.(config);
    await prepareManagedRequest(config, managed);
    return true;
  }

  /** Attach correlation headers from async logger context when available. */
  private attachTraceHeaders(config: InternalAxiosRequestConfig): void {
    const context = this.loggerContextStorage.getContext();
    if (!context) return;

    const correlationId = context.correlationId || context.requestId;
    if (correlationId && !config.headers["x-correlation-id"]) {
      config.headers["x-correlation-id"] = correlationId;
    }

    if (context.requestId && !config.headers["x-request-id"]) {
      config.headers["x-request-id"] = context.requestId;
    }
  }

  /** Handle 401 error by setting helpful message and clearing token */
  private handle401Error(error: AxiosError): void {
    const requestHeaders = error.config?.headers;
    const hasUserToken = !!requestHeaders?.["Authorization"];
    const hasClientToken = !!requestHeaders?.["x-client-token"];

    if (hasUserToken) {
      error.message =
        "Bearer token authentication failed - token may be invalid or expired";
    } else if (hasClientToken) {
      error.message =
        "Client token authentication failed - x-client-token may be invalid or expired";
    } else {
      error.message = "Authentication failed - token may be invalid";
    }

    // Clear client token on any 401
    this.tokenState.token = null;
    this.tokenState.expiresAt = null;
  }

  private async getClientToken(): Promise<string | null> {
    // If token exists and not expired (with 60s buffer), return it
    if (isTokenValid(this.tokenState)) {
      return this.tokenState.token;
    }

    // If refresh is already in progress, wait for it
    if (this.tokenRefreshPromise) {
      return this.tokenRefreshPromise;
    }

    // Check if we have a refresh callback (browser pattern)
    if (this.config.onClientTokenRefresh) {
      return this.executeTokenRefresh(() =>
        refreshClientTokenFromCallback(this.config, this.tokenState),
      );
    }

    // Fallback: Fetch new token using clientSecret (server-side only)
    if (this.config.clientSecret) {
      return this.executeTokenRefresh(() =>
        fetchClientToken(this.config, this.tokenState),
      );
    }

    return null;
  }

  /** Execute token refresh with promise deduplication */
  private async executeTokenRefresh(
    refreshFn: () => Promise<string>,
  ): Promise<string> {
    this.tokenRefreshPromise = refreshFn();
    try {
      return await this.tokenRefreshPromise;
    } finally {
      this.tokenRefreshPromise = null;
    }
  }

  /** Merge two AbortSignals into one */
  private mergeAbortSignals(
    signal1: AbortSignal,
    signal2: AbortSignal,
  ): AbortSignal {
    return AbortSignal.any([signal1, signal2]);
  }

  /** Execute axios request with timeout wrapper */
  private async executeWithTimeout<T>(
    axiosFn: (config: AxiosRequestConfig) => Promise<AxiosResponse<T>>,
    config?: AxiosRequestConfig,
  ): Promise<T> {
    const timeout = this.config.timeout ?? 30000;
    const controller = new AbortController();
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {
        controller.abort();
        reject(new Error(`Request timeout after ${timeout}ms`));
      }, timeout);
    });
    const requestConfig: AxiosRequestConfig = {
      ...config,
      signal: config?.signal
        ? this.mergeAbortSignals(
            controller.signal,
            config.signal as AbortSignal,
          )
        : controller.signal,
    };

    try {
      const response = await Promise.race([
        axiosFn(requestConfig),
        timeoutPromise,
      ]);
      validateHttpResponse(
        createDiagnosticSanitizer(this.config, response.config)(response.data),
        response.config?.url || "",
        this.config,
      );
      return response.data;
    } catch (error) {
      if (isAxiosError(error)) {
        const safeError = createMisoClientError(
          error,
          error.config?.url,
          this.config,
        );
        markOrdinaryAuthFailure(
          safeError,
          error.response?.status,
          error.response?.data,
        );
        throw safeError;
      }
      throw error;
    } finally {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    }
  }

  /** Execute request based on HTTP method */
  private async executeMethod<T>(
    method: "GET" | "POST" | "PUT" | "DELETE",
    url: string,
    data: unknown,
    config: AxiosRequestConfig,
  ): Promise<T> {
    switch (method) {
      case "GET":
        return this.get<T>(url, config);
      case "POST":
        return this.post<T>(url, data, config);
      case "PUT":
        return this.put<T>(url, data, config);
      case "DELETE":
        return this.delete<T>(url, config);
      default:
        throw new Error(`Unsupported HTTP method: ${method}`);
    }
  }

  /**
   * Get access to internal axios instance (for interceptors)
   * @returns The underlying Axios instance
   */
  getAxiosInstance(): AxiosInstance {
    return this.axios;
  }

  /** Credential-free transport used for non-controller targets. */
  getExternalAxiosInstance(): AxiosInstance {
    return this.external;
  }

  /**
   * Send GET request using client credentials
   * @param url - Request URL
   * @param config - Optional Axios request configuration
   * @returns Response data of type T
   */
  async get<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
    const client = this.transportFor(url, config);
    return this.executeWithTimeout<T>((cfg) => client.get<T>(url, cfg), config);
  }

  /**
   * Send POST request using client credentials.
   * Body is passed only as the second argument; any config.data is omitted to avoid
   * passing the body twice to axios (which would cause duplicate/conflicting body).
   * @param url - Request URL
   * @param data - Optional request body data
   * @param config - Optional Axios request configuration (data in config is ignored; use second arg)
   * @returns Response data of type T
   */
  async post<T>(
    url: string,
    data?: unknown,
    config?: AxiosRequestConfig,
  ): Promise<T> {
    const { data: _omit, ...restConfig } = config ?? {};
    const client = this.transportFor(url, config);
    return this.executeWithTimeout<T>(
      (cfg) => client.post<T>(url, data, cfg),
      restConfig as AxiosRequestConfig,
    );
  }

  /**
   * Send PUT request using client credentials.
   * Body is passed only as the second argument; any config.data is omitted to avoid
   * passing the body twice to axios (which would cause duplicate/conflicting body).
   * @param url - Request URL
   * @param data - Optional request body data
   * @param config - Optional Axios request configuration (data in config is ignored; use second arg)
   * @returns Response data of type T
   */
  async put<T>(
    url: string,
    data?: unknown,
    config?: AxiosRequestConfig,
  ): Promise<T> {
    const { data: _omit, ...restConfig } = config ?? {};
    const client = this.transportFor(url, config);
    return this.executeWithTimeout<T>(
      (cfg) => client.put<T>(url, data, cfg),
      restConfig as AxiosRequestConfig,
    );
  }

  /**
   * Send DELETE request using client credentials
   * @param url - Request URL
   * @param config - Optional Axios request configuration
   * @returns Response data of type T
   */
  async delete<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
    const client = this.transportFor(url, config);
    return this.executeWithTimeout<T>(
      (cfg) => client.delete<T>(url, cfg),
      config,
    );
  }

  /**
   * Generic method for all HTTP requests using client credentials
   * @param method - HTTP method (GET, POST, PUT, DELETE)
   * @param url - Request URL
   * @param data - Optional request body data
   * @param config - Optional Axios request configuration
   * @returns Response data of type T
   */
  async request<T>(
    method: "GET" | "POST" | "PUT" | "DELETE",
    url: string,
    data?: unknown,
    config?: AxiosRequestConfig,
  ): Promise<T> {
    return this.executeMethod<T>(method, url, data, config || {});
  }

  /** Send a request with an explicitly selected user credential. */
  async authenticatedRequest<T>(
    method: "GET" | "POST" | "PUT" | "DELETE",
    url: string,
    token: string,
    data?: unknown,
    config?: AxiosRequestConfig,
    authStrategy?: AuthStrategy,
  ): Promise<T> {
    if (authStrategy && !getManagedIdentity(this.config))
      return this.requestWithAuthStrategy<T>(
        method,
        url,
        authStrategy,
        data,
        config,
      );
    return this.executeMethod<T>(method, url, data, {
      ...config,
      headers: { ...config?.headers, Authorization: `Bearer ${token}` },
    });
  }

  /** Apply explicit principal selection. Only legacy strategies may try fallback methods. */
  async requestWithAuthStrategy<T>(
    method: "GET" | "POST" | "PUT" | "DELETE",
    url: string,
    authStrategy: AuthStrategy,
    data?: unknown,
    config?: AxiosRequestConfig,
  ): Promise<T> {
    if (!this.target.isController(url, config?.baseURL)) {
      return this.executeMethod<T>(method, url, data, config || {});
    }
    if (getManagedIdentity(this.config)) {
      return this.executeMethod<T>(
        method,
        url,
        data,
        managedStrategyConfig(authStrategy, config),
      );
    }
    return executeAuthStrategy(authStrategy, data, config, async (strategy) => {
      const guard = getRuntimeGuard(this.config);
      const token = guard ? await guard.token() : await this.getClientToken();
      const requestConfig = buildAuthStrategyConfig(
        strategy,
        token ?? null,
        config,
      );
      return this.executeMethod<T>(method, url, data, requestConfig);
    });
  }
}
