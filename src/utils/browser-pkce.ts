import { joinApiRoot, normalizeRootUrl } from "./url-join";

export interface BrowserPkceOptions {
  controllerUrl: string;
  /** Exact registered callback URL on the current browser origin. */
  redirectUri: string;
}

export interface BrowserPkceLoginOptions extends BrowserPkceOptions {
  /** Enabled Keycloak broker alias from browser configuration. */
  idpHint?: string;
  /** Attempt an existing Keycloak session without an interactive prompt. */
  silent?: boolean;
}

export interface BrowserPkceProvider {
  alias: string;
  displayName: string;
  providerId?: string;
}

export interface BrowserPkceConfig {
  clientId: string;
  redirectUri: string;
  codeChallengeMethod: "S256";
  providers: BrowserPkceProvider[];
}

/** A matching, unexpired silent transaction requires interactive login. */
export class BrowserPkceLoginRequiredError extends Error {
  readonly code = "browser_pkce_login_required";

  constructor() {
    super("browser_pkce_login_required");
    this.name = "BrowserPkceLoginRequiredError";
  }
}

type Transaction = {
  state: string;
  verifier: string;
  expiresAt: number;
  silent: boolean;
};
const CALLBACK_FIELDS = [
  "code",
  "state",
  "session_state",
  "iss",
  "error",
  "error_description",
];

function webUrl(value: string): URL {
  const url = new URL(value);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    (url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
    url.username ||
    url.password ||
    url.hash
  )
    throw new Error("browser_pkce_invalid_url");
  return url;
}

function configuration(options: BrowserPkceOptions) {
  const controller = webUrl(options.controllerUrl);
  const callback = webUrl(options.redirectUri);
  if (
    controller.search ||
    callback.origin !== window.location.origin ||
    CALLBACK_FIELDS.some((field) => callback.searchParams.has(field))
  ) {
    throw new Error("browser_pkce_invalid_configuration");
  }
  const root = normalizeRootUrl(controller.href);
  return {
    root,
    callback,
    key: "miso:browser-pkce:" + JSON.stringify([root, options.redirectUri]),
  };
}

function encode(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function browserRequest(
  root: string,
  path: string,
  body?: object,
  session = false,
) {
  try {
    const response = await fetch(joinApiRoot(root, path), {
      method: body ? "POST" : "GET",
      credentials: session ? "include" : "omit",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      ...(body && {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    });
    if (!response.ok) throw new Error();
    const envelope = await response.json();
    if (
      envelope?.success === false ||
      !envelope?.data ||
      typeof envelope.data !== "object"
    )
      throw new Error();
    return envelope.data as Record<string, unknown>;
  } catch {
    throw new Error("browser_pkce_request_failed");
  }
}

function decodeProvider(value: unknown): BrowserPkceProvider {
  if (!value || typeof value !== "object")
    throw new Error("browser_pkce_invalid_configuration");
  const { alias, displayName, providerId } = value as Record<string, unknown>;
  if (
    typeof alias !== "string" ||
    !alias ||
    typeof displayName !== "string" ||
    !displayName ||
    (providerId !== undefined && typeof providerId !== "string")
  )
    throw new Error("browser_pkce_invalid_configuration");
  return {
    alias,
    displayName,
    ...(providerId === undefined ? {} : { providerId }),
  };
}

async function readBrowserPkceConfig(
  root: string,
  redirectUri: string,
): Promise<BrowserPkceConfig> {
  const query = new URLSearchParams({ redirectUri });
  const config = await browserRequest(
    root,
    "/api/v1/auth/browser/config?" + query,
  );
  if (
    typeof config.clientId !== "string" ||
    !config.clientId ||
    config.redirectUri !== redirectUri ||
    config.codeChallengeMethod !== "S256" ||
    (config.providers !== undefined && !Array.isArray(config.providers))
  )
    throw new Error("browser_pkce_invalid_configuration");
  return {
    clientId: config.clientId,
    redirectUri,
    codeChallengeMethod: "S256",
    providers: (config.providers ?? []).map(decodeProvider),
  };
}

/** Read the registered callback configuration and the available broker buttons. */
export async function getBrowserPkceConfig(
  options: BrowserPkceOptions,
): Promise<BrowserPkceConfig> {
  return readBrowserPkceConfig(
    configuration(options).root,
    options.redirectUri,
  );
}

/** Start a five-minute, single-tab login and return its validated redirect URL. */
export async function beginBrowserPkceLogin(
  options: BrowserPkceLoginOptions,
): Promise<string> {
  const { root, key, callback } = configuration(options);
  const redirectUri = options.redirectUri;
  const config = await readBrowserPkceConfig(root, redirectUri);
  const idpHint = options.idpHint?.trim();
  const silent = options.silent === true;
  const state = encode(crypto.getRandomValues(new Uint8Array(32)));
  const verifier = encode(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = encode(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
    ),
  );
  const expiresAt = Date.now() + 300000;
  const login = await browserRequest(root, "/api/v1/auth/browser/login", {
    clientId: config.clientId,
    redirectUri,
    state,
    codeChallenge: challenge,
    ...(idpHint ? { idpHint } : {}),
    ...(silent ? { silent } : {}),
  });
  if (typeof login.loginUrl !== "string" || login.state !== state)
    throw new Error("browser_pkce_invalid_login");
  const url = webUrl(login.loginUrl);
  const directCallback =
    silent &&
    isLoginRequired(url, state) &&
    matchesCallback(scrubCallback(url), callback);
  if (!directCallback) {
    validateLoginParameters(url, {
      client_id: config.clientId,
      redirect_uri: redirectUri,
      state,
      response_type: "code",
      code_challenge_method: "S256",
      code_challenge: challenge,
      ...(idpHint ? { kc_idp_hint: idpHint } : {}),
      ...(silent ? { prompt: "none" } : {}),
    });
  }
  const transaction: Transaction = {
    state,
    verifier,
    expiresAt,
    silent,
  };
  window.sessionStorage.setItem(key, JSON.stringify(transaction));
  return url.href;
}

function validateLoginParameters(
  url: URL,
  expected: Record<string, string>,
): void {
  for (const [field, value] of Object.entries(expected)) {
    const supplied = url.searchParams.getAll(field);
    if (supplied.length !== 1 || supplied[0] !== value)
      throw new Error("browser_pkce_invalid_login");
  }
}

function scrubCallback(url: URL): URL {
  const clean = new URL(url.href);
  for (const field of CALLBACK_FIELDS) clean.searchParams.delete(field);
  clean.hash = "";
  return clean;
}

function matchesCallback(actual: URL, expected: URL): boolean {
  return (
    actual.origin === expected.origin &&
    actual.pathname === expected.pathname &&
    actual.searchParams.toString() === expected.searchParams.toString()
  );
}

function isLoginRequired(url: URL, state: string): boolean {
  const errors = url.searchParams.getAll("error");
  const states = url.searchParams.getAll("state");
  return (
    errors.length === 1 &&
    errors[0] === "login_required" &&
    states.length === 1 &&
    states[0] === state &&
    !url.searchParams.has("code")
  );
}

function consumeCallback(callback: URL, key: string) {
  const current = new URL(window.location.href);
  const clean = scrubCallback(current);
  if (!matchesCallback(clean, callback))
    throw new Error("browser_pkce_invalid_callback");

  window.history.replaceState(window.history.state, "", clean.href);
  const stored = window.sessionStorage.getItem(key);
  window.sessionStorage.removeItem(key);
  if (!stored) throw new Error("browser_pkce_invalid_callback");

  const states = current.searchParams.getAll("state");
  const transaction = readTransaction(stored);
  if (
    states.length !== 1 ||
    transaction.state !== states[0] ||
    transaction.expiresAt <= Date.now()
  )
    throw new Error("browser_pkce_invalid_callback");
  if (transaction.silent && isLoginRequired(current, transaction.state))
    throw new BrowserPkceLoginRequiredError();

  const codes = current.searchParams.getAll("code");
  if (
    current.searchParams.has("error") ||
    codes.length !== 1 ||
    !codes[0] ||
    codes[0].length > 4096
  )
    throw new Error("browser_pkce_invalid_callback");
  return {
    code: codes[0],
    state: transaction.state,
    codeVerifier: transaction.verifier,
  };
}

function readTransaction(stored: string): Transaction {
  try {
    const parsed: Partial<Transaction> = JSON.parse(stored);
    if (
      typeof parsed.state === "string" &&
      typeof parsed.expiresAt === "number" &&
      Number.isFinite(parsed.expiresAt) &&
      typeof parsed.verifier === "string" &&
      /^[A-Za-z0-9_-]{43}$/.test(parsed.verifier)
    )
      return {
        state: parsed.state,
        verifier: parsed.verifier,
        expiresAt: parsed.expiresAt,
        silent: parsed.silent === true,
      };
  } catch {
    // Invalid browser storage may contain confidential callback material.
  }
  throw new Error("browser_pkce_invalid_callback");
}

/** Consume this tab's callback once. Miso establishes the user session with cookies. */
export async function finishBrowserPkceLogin(
  options: BrowserPkceOptions,
): Promise<unknown> {
  const { root, key, callback } = configuration(options);
  const payload = consumeCallback(callback, key);
  const result = await browserRequest(
    root,
    "/api/v1/auth/browser/callback",
    payload,
    true,
  );
  if (
    !result.user ||
    typeof result.user !== "object" ||
    Array.isArray(result.user)
  )
    throw new Error("browser_pkce_invalid_user");
  return result.user;
}
