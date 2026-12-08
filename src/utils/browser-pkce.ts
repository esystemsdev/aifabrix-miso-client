import { joinApiRoot, normalizeRootUrl } from "./url-join";

export interface BrowserPkceOptions {
  controllerUrl: string;
  /** Exact registered callback URL on the current browser origin. */
  redirectUri: string;
}

type Transaction = { state: string; verifier: string; expiresAt: number };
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

/** Start a five-minute, single-tab login and return the validated authorization URL. */
export async function beginBrowserPkceLogin(
  options: BrowserPkceOptions,
): Promise<string> {
  const { root, key } = configuration(options);
  const redirectUri = options.redirectUri;
  const query = new URLSearchParams({ redirectUri });
  const config = await browserRequest(
    root,
    "/api/v1/auth/browser/config?" + query,
  );
  if (
    typeof config.clientId !== "string" ||
    !config.clientId ||
    config.redirectUri !== redirectUri ||
    config.codeChallengeMethod !== "S256"
  )
    throw new Error("browser_pkce_invalid_configuration");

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
  });
  const expected = {
    client_id: config.clientId,
    redirect_uri: redirectUri,
    state,
    response_type: "code",
    code_challenge_method: "S256",
    code_challenge: challenge,
  };
  if (typeof login.loginUrl !== "string" || login.state !== state)
    throw new Error("browser_pkce_invalid_login");
  const url = webUrl(login.loginUrl);
  for (const [field, value] of Object.entries(expected)) {
    const supplied = url.searchParams.getAll(field);
    if (supplied.length !== 1 || supplied[0] !== value)
      throw new Error("browser_pkce_invalid_login");
  }
  const transaction: Transaction = {
    state,
    verifier,
    expiresAt,
  };
  window.sessionStorage.setItem(key, JSON.stringify(transaction));
  return url.href;
}

function consumeCallback(callback: URL, key: string) {
  const current = new URL(window.location.href);
  const codes = current.searchParams.getAll("code");
  const states = current.searchParams.getAll("state");
  const denied = current.searchParams.has("error");
  for (const field of CALLBACK_FIELDS) current.searchParams.delete(field);
  current.hash = "";
  if (
    current.origin !== callback.origin ||
    current.pathname !== callback.pathname ||
    current.searchParams.toString() !== callback.searchParams.toString()
  )
    throw new Error("browser_pkce_invalid_callback");
  window.history.replaceState(window.history.state, "", current.href);
  const stored = window.sessionStorage.getItem(key);
  window.sessionStorage.removeItem(key);
  if (
    !stored ||
    denied ||
    codes.length !== 1 ||
    !codes[0] ||
    codes[0].length > 4096 ||
    states.length !== 1
  )
    throw new Error("browser_pkce_invalid_callback");
  const transaction = readTransaction(stored);
  if (transaction.state !== states[0] || transaction.expiresAt <= Date.now())
    throw new Error("browser_pkce_invalid_callback");
  return {
    code: codes[0],
    state: states[0],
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
