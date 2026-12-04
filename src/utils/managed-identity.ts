import axios, { AxiosHeaders, type InternalAxiosRequestConfig } from "axios";
import { decodeJwt } from "jose";
import type { Agent } from "node:https";
import type { MisoClientConfig } from "../types/config.types";
import type { ManagedIdentityOptions } from "../bootstrap/types";
import { resolveControllerUrl } from "./controller-url-resolver";
import { MisoClientError } from "./errors";
import { RequestTarget } from "./request-target";
import type { TokenState } from "./client-token-manager";

type Transport = { agent: Agent; fingerprint: string; materialHash: string };
type Credential = { token: string; agent: Agent };
type ManagedRequest = InternalAxiosRequestConfig & {
  misoAnonymousRequest?: boolean;
  misoManagedRequest?: boolean;
  misoManagedRetried?: boolean;
};

const sessions = new WeakMap<MisoClientConfig, ManagedIdentitySession>();
const TIMEOUT = 10000;
const MAX_TOKEN_LENGTH = 65536;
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

function failure(message: string, status = 400): MisoClientError {
  return new MisoClientError(
    message,
    undefined,
    undefined,
    status,
    "client-credentials",
  );
}

function trustedUrl(value: string): URL {
  try {
    const url = new URL(value);
    if (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    )
      return url;
  } catch {
    /* Configuration values are not diagnostics. */
  }
  throw failure("Invalid managed identity endpoint");
}

/** Storage is reloadable. A new certificate or trust context cannot reuse the old bearer. */
class ManagedIdentitySession {
  readonly receiver: URL;
  readonly #options: ManagedIdentityOptions;
  readonly #tokenUrl: string;
  readonly #scope: string;
  readonly #clientId: string;
  readonly #issuer: string;
  readonly #builtin: typeof process.getBuiltinModule;
  #transport?: Transport;
  #cached: TokenState & { scope?: string } = { token: null, expiresAt: null };
  #pending?: Promise<Credential>;
  #generation = 0;
  #publicTransport?: { agent: Agent; caHash: string };

  constructor(config: MisoClientConfig) {
    if (
      typeof window !== "undefined" ||
      typeof process === "undefined" ||
      typeof process.getBuiltinModule !== "function"
    )
      throw failure("Managed identity requires a Node.js server runtime");
    const options = config.managedIdentityOptions;
    if (
      !config.clientId?.trim() ||
      !options?.audience?.trim() ||
      !options.certificatePath ||
      !options.privateKeyPath
    )
      throw failure("Missing managed identity configuration");
    this.#builtin = process.getBuiltinModule.bind(process);
    this.#options = { ...options };
    this.#clientId = config.clientId;
    const issuer = trustedUrl(options.issuerUrl);
    try {
      this.receiver = trustedUrl(resolveControllerUrl(config));
    } catch {
      throw failure("Invalid managed identity receiver");
    }
    this.#issuer = issuer.href.replace(/\/+$/, "");
    this.#tokenUrl = this.#issuer + "/protocol/openid-connect/token";
    this.#scope = JSON.stringify([
      this.#issuer,
      this.#clientId,
      options.audience,
      "tls_client_auth",
    ]);
  }

  private async refreshTransport(): Promise<Transport> {
    try {
      const { readFile } = this.#builtin("node:fs/promises");
      const { X509Certificate, createHash, createPrivateKey } =
        this.#builtin("node:crypto");
      const { Agent } = this.#builtin("node:https");
      const { certificatePath, privateKeyPath, caPath } = this.#options;
      const [cert, key, ca] = await Promise.all([
        readFile(certificatePath),
        readFile(privateKeyPath),
        caPath ? readFile(caPath) : undefined,
      ]);
      const x509 = new X509Certificate(cert);
      const fingerprint = createHash("sha256")
        .update(x509.raw)
        .digest("base64url");
      const materialHash = createHash("sha256")
        .update(cert)
        .update(key)
        .update(ca ?? "")
        .digest("hex");
      if (this.#transport?.materialHash === materialHash)
        return this.#transport;
      if (!x509.checkPrivateKey(createPrivateKey(key))) throw new Error();
      this.closeTransport();
      this.#transport = {
        agent: new Agent({ cert, key, ca, rejectUnauthorized: true }),
        fingerprint,
        materialHash,
      };
      return this.#transport;
    } catch {
      this.closeTransport();
      throw failure("Managed identity TLS credentials unavailable");
    }
  }

  /** Trust the receiver without reading or presenting workload credentials. */
  async publicAgent(): Promise<Agent> {
    try {
      const { readFile } = this.#builtin("node:fs/promises");
      const { createHash } = this.#builtin("node:crypto");
      const { Agent } = this.#builtin("node:https");
      const ca = this.#options.caPath
        ? await readFile(this.#options.caPath)
        : undefined;
      const caHash = createHash("sha256")
        .update(ca ?? "")
        .digest("hex");
      if (this.#publicTransport?.caHash !== caHash) {
        this.#publicTransport?.agent.destroy();
        this.#publicTransport = {
          agent: new Agent({ ca, rejectUnauthorized: true }),
          caHash,
        };
      }
      return this.#publicTransport.agent;
    } catch {
      throw failure("Managed identity receiver trust unavailable");
    }
  }

  private async resolve(): Promise<Credential> {
    const generation = this.#generation;
    const transport = await this.refreshTransport();
    if (generation !== this.#generation) {
      this.closeTransport();
      throw failure("Managed identity token unavailable", 503);
    }
    const scope = `${this.#scope}:${transport.fingerprint}`;
    if (
      this.#cached.scope !== scope ||
      !this.#cached.token ||
      !this.#cached.expiresAt ||
      this.#cached.expiresAt.getTime() <= Date.now()
    ) {
      this.#cached = await this.acquire(transport, scope, generation);
    }
    if (!this.#cached.token)
      throw failure("Managed identity token unavailable", 503);
    return { token: this.#cached.token, agent: transport.agent };
  }

  private async acquire(
    transport: Transport,
    scope: string,
    generation: number,
  ): Promise<TokenState & { scope: string }> {
    const body = new URLSearchParams({
      grant_type: "client_credentials",
      client_id: this.#clientId,
    });
    const started = Date.now();
    try {
      const { data } = await axios
        .create()
        .post(this.#tokenUrl, body.toString(), {
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          adapter: "http",
          httpsAgent: transport.agent,
          maxRedirects: 0,
          proxy: false,
          timeout: TIMEOUT,
          signal: AbortSignal.timeout(TIMEOUT),
          maxContentLength: 262144,
        });
      if (generation !== this.#generation || this.#transport !== transport)
        throw new Error();
      const { token, expiry } = this.validateGrant(
        data,
        transport.fingerprint,
        started,
      );
      const margin = Math.min(30000, (expiry - started) / 10);
      return { token, scope, expiresAt: new Date(expiry - margin) };
    } catch {
      throw failure("Managed identity token acquisition failed", 502);
    }
  }

  private validateGrant(data: unknown, fingerprint: string, started: number) {
    const {
      access_token: token,
      token_type: kind,
      expires_in: seconds,
    } = (data ?? {}) as Record<string, unknown>;
    if (
      typeof token !== "string" ||
      token.length > MAX_TOKEN_LENGTH ||
      typeof kind !== "string" ||
      kind.toLowerCase() !== "bearer" ||
      typeof seconds !== "number" ||
      !Number.isSafeInteger(seconds) ||
      seconds <= 0 ||
      seconds > 2147483
    )
      throw new Error();
    const expiry = Math.min(
      this.boundExpiry(token, fingerprint),
      started + seconds * 1000,
    );
    if (expiry <= Date.now()) throw new Error();
    return { token, expiry };
  }

  private boundExpiry(token: string, fingerprint: string): number {
    const { iss, azp, aud, cnf, exp } = decodeJwt(token);
    const audiences = Array.isArray(aud) ? aud : [aud];
    const binding = (cnf as Record<string, unknown> | undefined)?.["x5t#S256"];
    if (
      iss !== this.#issuer ||
      azp !== this.#clientId ||
      !audiences.includes(this.#options.audience) ||
      binding !== fingerprint ||
      typeof exp !== "number" ||
      !Number.isSafeInteger(exp)
    )
      throw new Error();
    return exp * 1000;
  }

  credentials(): Promise<Credential> {
    this.#pending ??= this.resolve().finally(() => {
      this.#pending = undefined;
    });
    return this.#pending;
  }

  clear(token: unknown): void {
    if (typeof token === "string" && token === `Bearer ${this.#cached.token}`)
      this.#cached = { token: null, expiresAt: null };
  }

  private closeTransport(): void {
    this.#cached = { token: null, expiresAt: null };
    this.#transport?.agent.destroy();
    this.#transport = undefined;
  }

  close(): void {
    this.#generation++;
    this.#publicTransport?.agent.destroy();
    this.#publicTransport = undefined;
    this.closeTransport();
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
