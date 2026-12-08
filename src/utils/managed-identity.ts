import axios, { AxiosHeaders, type InternalAxiosRequestConfig } from "axios";
import type { Agent } from "node:https";
import type { MisoClientConfig } from "../types/config.types";
import { resolveControllerUrl } from "./controller-url-resolver";
import { RequestTarget } from "./request-target";
import {
  managedSettings,
  managedUrl,
  managedFailure as failure,
} from "./managed-settings";
import {
  acquireManagedToken,
  type ManagedSignInSettings,
} from "./managed-keycloak-signin";

type Credential = { token: string; agent: Agent };
type ManagedRequest = InternalAxiosRequestConfig & {
  misoAnonymousRequest?: boolean;
  misoManagedRequest?: boolean;
  misoManagedRetried?: boolean;
};
const sessions = new WeakMap<MisoClientConfig, ManagedIdentitySession>();
const SESSION_PATHS = new Set([
  "/api/v1/auth/login",
  "/api/v1/auth/callback",
  "/api/v1/auth/refresh",
  "/api/v1/auth/login/device/token",
  "/api/v1/auth/login/device/refresh",
]);
const REPLAYABLE_METHODS = new Set(["get", "head", "options", "put", "delete"]);
const LEGACY_TOKEN_PATHS = new Set([
  "/api/v1/auth/token",
  "/api/v1/auth/client-token",
  "/api/v1/auth/validate-client-token",
]);

/** Per-config managed session; no certificate, shared legacy cache or secret fallback. */
class ManagedIdentitySession {
  readonly receiver: URL;
  readonly settings: ManagedSignInSettings;
  readonly #clientId: string;
  #cached?: Awaited<ReturnType<typeof acquireManagedToken>>;
  #pending?: Promise<Credential>;
  #generation = 0;
  #agent?: Agent;

  constructor(config: MisoClientConfig) {
    this.settings = managedSettings(config);
    this.#clientId = config.clientId;
    this.receiver = managedUrl(resolveControllerUrl(config));
  }

  async publicAgent(): Promise<Agent> {
    this.#agent ??= new (process.getBuiltinModule("node:https").Agent)({
      rejectUnauthorized: true,
    });
    return this.#agent;
  }

  private async resolve(): Promise<Credential> {
    const generation = this.#generation;
    if (!this.#cached || this.#cached.renewAt <= Date.now()) {
      const next = await acquireManagedToken(this.#clientId, this.settings);
      if (generation !== this.#generation)
        throw failure("managed_identity_session_changed", 503);
      this.#cached = next;
    }
    return { token: this.#cached.token, agent: await this.publicAgent() };
  }

  credentials(): Promise<Credential> {
    this.#pending ??= this.resolve().finally(() => {
      this.#pending = undefined;
    });
    return this.#pending;
  }

  clear(token: unknown): void {
    if (
      typeof token === "string" &&
      token === `Bearer ${this.#cached?.token}`
    ) {
      this.#cached = undefined;
      this.#generation++;
    }
  }

  close(): void {
    this.#generation++;
    this.#cached = undefined;
    this.#agent?.destroy();
    this.#agent = undefined;
  }
}

export function getManagedIdentity(
  config: MisoClientConfig,
): ManagedIdentitySession | undefined {
  let session = sessions.get(config);
  if (!session) {
    if (config.managedIdentity !== true) return undefined;
    session = new ManagedIdentitySession(config);
    sessions.set(config, session);
  }
  return session;
}

function isReceiverOrigin(url: URL, receiver: URL): boolean {
  return url.origin === receiver.origin && !url.username && !url.password;
}

function assertReceiver(config: ManagedRequest, receiver: URL): string {
  try {
    const route = config.url ?? "";
    const base = new URL(config.baseURL || receiver.href);
    if (
      route.startsWith("//") ||
      /[\\]/.test(route) ||
      config.auth ||
      config.socketPath ||
      config.transport
    )
      throw new Error();
    const url = new URL(
      axios.getUri({
        baseURL: base.href,
        url: route,
        allowAbsoluteUrls: config.allowAbsoluteUrls,
      }),
    );
    const prefix = receiver.pathname.replace(/\/+$/, "");
    if (
      !isReceiverOrigin(base, receiver) ||
      !isReceiverOrigin(url, receiver) ||
      /%(?:25|2f|5c)/i.test(url.pathname) ||
      (url.pathname !== prefix && !url.pathname.startsWith(`${prefix}/`))
    )
      throw new Error();
    config.baseURL = "";
    config.url = url.href;
    config.allowAbsoluteUrls = true;
    return url.pathname.slice(prefix.length).replace(/\/+$/, "");
  } catch {
    throw failure("Untrusted managed identity request target");
  }
}

/** Node transport is pinned before any material is resolved or attached. */
export async function prepareManagedRequest(
  config: ManagedRequest,
  session: ManagedIdentitySession,
): Promise<void> {
  const path = assertReceiver(config, session.receiver);
  if (LEGACY_TOKEN_PATHS.has(path))
    throw failure(
      "Legacy token endpoints are unavailable in managed identity mode",
    );
  const headers = AxiosHeaders.from(config.headers);
  if (
    ["x-client-token", "x-client-id", "x-client-secret"].some((name) =>
      headers.has(name),
    )
  )
    throw failure("managed_identity_conflicting_credentials");
  RequestTarget.stripSdkCredentials(headers);
  headers.delete("Host");
  config.headers = headers;
  config.maxRedirects = 0;
  config.adapter = "http";
  config.httpsAgent = undefined;
  config.proxy = false;
  if (
    headers.has("Authorization") ||
    config.misoAnonymousRequest ||
    SESSION_PATHS.has(path)
  ) {
    config.httpsAgent = await session.publicAgent();
    return;
  }
  const { token, agent } = await session.credentials();
  config.proxy = false;
  config.httpsAgent = agent;
  config.misoManagedRequest = true;
  headers.set("Authorization", `Bearer ${token}`);
}

export function isManagedRequest(config: unknown): boolean {
  return (config as ManagedRequest | undefined)?.misoManagedRequest === true;
}

/** A body can be sent again when it is absent or already serialized in memory. */
function isResendableBody(data: unknown): boolean {
  return (
    data === undefined ||
    data === null ||
    typeof data === "string" ||
    data instanceof URLSearchParams ||
    data instanceof ArrayBuffer ||
    ArrayBuffer.isView(data)
  );
}

/**
 * Handle a 401 on a managed request: clear the rejected bearer, then prepare
 * one replay so it acquires a fresh grant. Returns false when the request is
 * not managed, was already replayed, or cannot be replayed.
 */
export function prepareManagedRetry(
  error: { config?: unknown; response?: { status: number } },
  session: ManagedIdentitySession | undefined,
): boolean {
  const request = error.config as ManagedRequest | undefined;
  if (
    error.response?.status !== 401 ||
    !session ||
    request?.misoManagedRequest !== true
  )
    return false;
  session.clear(AxiosHeaders.from(request.headers).get("Authorization"));
  if (
    request.misoManagedRetried === true ||
    !REPLAYABLE_METHODS.has((request.method ?? "get").toLowerCase()) ||
    !isResendableBody(request.data)
  )
    return false;
  request.misoManagedRetried = true;
  request.misoManagedRequest = false;
  request.headers = AxiosHeaders.from(request.headers);
  request.headers.delete("Authorization");
  return true;
}
