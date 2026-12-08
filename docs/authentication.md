# Authentication

How to work with tokens, validate them, get user info, and handle login/logout. Minimal examples only.

## Server managed identity

Both paths remain supported during migration. With `managedIdentity` absent or false,
the existing client ID/secret and client-token flow is unchanged. Set it to true explicitly
for Miso 359 key-based authentication. A failure never switches paths.

```typescript
import { MisoClient, loadConfig } from "@aifabrix/miso-client";

const config = {
  ...loadConfig(),
  managedIdentity: true,
  applicationKey: "dataplane",
};
const client = new MisoClient(config);
await client.initialize(); // Refuses a missing signing key before the app starts.
try {
  await client.requestWithAuthStrategy("GET", "/api/v1/auth/roles", {
    methods: ["client-token"], // In managed mode this explicitly selects the workload.
  });
} finally {
  await client.disconnect();
}
```

Use the registered key-client id in `MISO_CLIENTID` (`MISO_CLIENT_ID` is the fallback alias).
Existing Keycloak settings supply the trusted endpoints: `KEYCLOAK_SERVER_URL`,
`KEYCLOAK_REALM`, optional `KEYCLOAK_PUBLIC_SERVER_URL`, and `KEYCLOAK_CLIENT_ID`
(Miso's audience, not the caller id). TLS trust uses Node's standard trust configuration.
The old certificate, private-key path, CA path, issuerUrl and audience managed options are refused.

On Docker the SDK signs ES256 assertions with the owner-only P-256 PKCS #8 key at
`/mnt/miso-key/signing-key.pem`. Builder creates and mounts that app's key; the SDK never
creates, writes or registers it. On Azure set `MISO_CLIENT_KEY_ID` to the unversioned Key Vault
key identifier. The SDK uses ManagedIdentityCredential and Key Vault sign; it does not use a
client secret or export a private key. The public key and signature use the same resolved version.
Key references can also be supplied as server-only `managedIdentityOptions.keyId`.

The SDK sends `private_key_jwt` client assertions to Keycloak and uses the resulting Bearer
without a client certificate or cnf binding. Renewal reads the current key. An invalid_client
response gets one fresh-assertion retry; there is no secret fallback. A replayable managed resource
request gets at most one renewal/replay after 401. POST, streams and 403 are not replayed.
Explicit user and anonymous calls do not acquire managed credentials. Miso owns RBAC and binding.
Managed grant tokens are checked against the configured Keycloak JWKS before caching.

Legacy settings may remain during transition and are logged by name only when managed mode is
selected. They remain usable by a separate legacy client and the isolated legacy browser helper;
they are never used by a managed server request. Miso retires legacy first after consumer proof,
then a later SDK release removes the client path. Recovery is fix-forward, not rollback.

### Calls to another receiver

```typescript
import { createManagedReceiverClient } from "@aifabrix/miso-client/bootstrap";

const receiver = createManagedReceiverClient(config, {
  url: "https://services.example/dataplane",
  applicationKey: "dataplane",
});
await receiver.post("/sync", payload);
```

The target URL must come from trusted application configuration. This creates a separate session
pinned to that receiver origin and audience; it cannot add an audience grant in Keycloak.

### Accepting managed callers

```typescript
import { ManagedReceiverVerifier } from "@aifabrix/miso-client/bootstrap";
import { requireManagedIdentity } from "@aifabrix/miso-client";

const verifier = new ManagedReceiverVerifier(config, {
  applicationId: runtime.context!.applicationId,
  environmentId: runtime.context!.environmentId,
  maxAgeSeconds: 60,
});
app.post(
  "/sync",
  requireManagedIdentity(verifier, ["users:sync"]),
  syncHandler,
);
```

The verifier checks each token against trusted Keycloak JWKS, issuer, receiver application key,
expiry and authorized client. Access-token algorithms default to RS256 and may be configured
explicitly; they are independent of the ES256 client assertion. Miso then validates the active
binding and returns current permissions scoped to the authenticated receiver. The middleware
places that context in `res.locals.managedIdentity`. Policy results are cached at most 60 seconds,
never past token/policy expiry; denials and outages fail closed. Configure the receiver's own
trusted installation ids, not ids from the incoming request.

The receiver contract currently follows the reviewed Miso 359 working-tree fixture. Production
qualification and a released shared fixture are still required before consumer rollout.

## Get token from request

```typescript
const token = client.getToken(req); // Reads Authorization: Bearer <token>
```

Use this in middleware or route handlers to obtain the user JWT. `getToken(req)` only reads **`req.headers.authorization`** (with or without a `Bearer ` prefix).

### Custom header or cookie (e.g. `miso_token`)

If your platform sends the token under a different name (e.g. header `miso_token` or a cookie), read it yourself and pass the string to the SDK:

```typescript
const token = req.headers["miso_token"] ?? req.cookies?.miso_token ?? null;
if (token) {
  const isValid = await client.validateToken(token);
  const user = await client.getUser(token);
}
```

The SDK accepts the token string for `validateToken`, `getUser`, `logout`, etc.; it does not read custom headers or cookies for you.

## Validate token

```typescript
const isValid = await client.validateToken(token);
if (!isValid) {
  return res.status(401).json({ error: "Unauthorized" });
}
```

Results are cached by user (default TTL 15 min). See [redis.md](redis.md).

## Get user info

```typescript
const user = await client.getUser(token);
if (user) {
  console.log(user.username, user.id);
}
```

Returns user object or `null` if invalid.

## Login

Get a login URL and redirect the user to Keycloak. The controller validates the redirect URL against your app.

```typescript
const response = await client.login({
  redirect: "https://myapp.com/dashboard", // Where to send user after login
  state: "optional-csrf-state",
});
// Redirect browser to response.loginUrl
window.location.href = response.loginUrl;
```

After authentication, the controller redirects the user to your `redirect` URL.

## Logout

Invalidate the user token and clear token-validation cache:

```typescript
await client.logout({ token });
```

## Token refresh

Exchange a refresh token for a new access token (or use cookie-first refresh without payload):

```typescript
const response = await client.refreshToken(refreshToken);
if (response) {
  console.log(response.accessToken, response.expiresIn);
}
```

Cookie-first browser flow can call the same endpoint with no `refreshToken` body:

```typescript
const response = await client.refreshToken();
```

Returns `null` on error.

## Browser session restore and cleanup

For browser clients, configure the DataClient `browserSession` object. Its required
`restore` callback runs first; optional `refresh` is a single fallback only for typed
`unauthorized` or `invalid` restore failures. Use `clearCachedAuthState` for targeted
runtime auth-cache cleanup before that fallback.

This keeps refresh/session secrets outside browser-accessible storage and keeps browser access-token handling runtime-memory-only.

### Browser UI helpers

Shared helpers for React apps (miso-ui, dataplane app-ui) — avoid duplicating `fetch` to controller auth routes:

```typescript
import {
  AUTH_CONTROLLER_PATHS,
  DataClient,
  createCookieSessionCallbacks,
  ensureBrowserAccessToken,
  resolveBrowserApiBaseUrl,
  alignLoopbackHostnameWithPage,
  isUnauthorizedApiError,
  isInactiveTokenMessage,
  extractClientTokenFromUrl,
  removeClientTokenFromUrl,
} from "@aifabrix/miso-client";

const getBaseUrl = () =>
  alignLoopbackHostnameWithPage(
    resolveBrowserApiBaseUrl({
      explicitMisoApiBaseUrl: import.meta.env.VITE_MISO_API_BASE_URL,
      configuredApiBaseUrl: import.meta.env.VITE_API_BASE_URL,
      pageOrigin: window.location.origin,
      basePath: import.meta.env.BASE_URL,
    }),
  );

const browserSession = createCookieSessionCallbacks({
  getBaseUrl,
  onAccessToken: async (result) => {
    /* keep result.accessToken in app runtime memory only */
  },
});
// result includes access-token expiry metadata only (no refreshToken field)

const dataClient = new DataClient({
  baseUrl: getBaseUrl(),
  misoConfig: { controllerUrl: getBaseUrl(), clientId: "my-client" },
  browserSession,
});

// After full page load when HttpOnly refresh cookie exists:
await ensureBrowserAccessToken({
  getBaseUrl,
  getAccessToken: () => null,
  onAccessToken: async (result) => {
    /* store access token */
  },
});

// Explicit recovery always enters the same coordinator:
const recovered = await dataClient.recoverBrowserSession("manual");

// Drain recovery before the application calls server logout or replaces the client:
await dataClient.dispose();
```

| Helper                                              | Use when                                                                         |
| --------------------------------------------------- | -------------------------------------------------------------------------------- |
| `resolveBrowserApiBaseUrl`                          | UI and API on different dev ports — use page origin so Vite/nginx proxies `/api` |
| `alignLoopbackHostnameWithPage`                     | `localhost` vs `127.0.0.1` must match the tab the user signed in with            |
| `createCookieSessionCallbacks`                      | Build the single-attempt DataClient `browserSession` callbacks                   |
| `dataClient.recoverBrowserSession("manual")`        | Explicit recovery through the shared coordinator                                 |
| `isUnauthorizedApiError` / `isInactiveTokenMessage` | Classify 401 and inactive-token errors                                           |

Paths: `AUTH_CONTROLLER_PATHS` (`session`, `refresh`, `login`, `callback`, `logout`, `clientToken`). See [dataclient.md](dataclient.md#enterprise-auth-flow).

## Summary

| Need                 | Method                               |
| -------------------- | ------------------------------------ |
| Token from request   | `client.getToken(req)`               |
| Check if token valid | `client.validateToken(token)`        |
| User info            | `client.getUser(token)`              |
| Login URL            | `client.login({ redirect, state? })` |
| Logout               | `client.logout({ token })`           |
| Refresh token        | `client.refreshToken(refreshToken?)` |

See [quick-start.md](quick-start.md) for init and [authorization.md](authorization.md) for roles and permissions.

## Local and remote startup

For one Node-only startup helper that preserves local credentials and older controller
compatibility, see [Initialize application secrets](application-bootstrap.md).
Remote configuration is opt-in with `MISO_AUTH_MODE=client-credentials`.

## Explicit authentication strategies

`requestWithAuthStrategy()` and HTTP `authenticatedRequest(..., authStrategy)`
try available methods in the configured order. Only an ordinary HTTP 401 advances
an explicit strategy to its next method. A Bearer attempt still sends the current
application token as `x-client-token`; a client-token attempt removes the user
Authorization header. Token refresh remains owned by the existing client/runtime.

The compatibility name `client-credentials` now resolves a client token. Client ID
and secret are sent only to the configured initial token grant, never to ordinary
controller endpoints. This does not switch application tokens to Bearer headers.

403, 422, 429, server errors, network failures, cancellation and typed bootstrap
failures do not trigger fallback. Managed expiry may refresh for a later call but
never replays the failed operation. Streams and other non-replayable payloads are
not retried. Calls without an explicit strategy retain their existing behavior.
External-origin requests do not acquire SDK credentials or use this fallback loop;
provide external provider credentials explicitly in request config headers.

### Server-only managed options

Import `ManagedIdentityOptions` from `@aifabrix/miso-client/bootstrap` when typing
protected deployment settings. DataClient does not accept managed options and
rejects them before initialization, even if `managedIdentity` is false. Use
MisoClient or `initSecrets` for Node workloads. Explicit human and anonymous calls
use normal TLS trust without signing an application assertion.
