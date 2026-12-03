# Authentication

How to work with tokens, validate them, get user info, and handle login/logout. Minimal examples only.

## Server managed identity

A Node.js service can opt in to Keycloak certificate authentication with a Miso
controller that supports managed identity. Set the workload's existing client ID,
the Keycloak realm issuer, the expected Miso audience, and the paths to the
deployment-provisioned X.509 certificate and private key. Set `caPath` when the
issuer or receiver uses a private TLS CA.

```typescript
import { MisoClient, type MisoClientConfig } from "@aifabrix/miso-client";

const config: MisoClientConfig = {
  controllerUrl: "https://services.example/miso",
  clientId: "my-workload-client-id",
  managedIdentity: true,
  managedIdentityOptions: {
    issuerUrl: "https://login.example/realms/fabrix",
    audience: "miso-controller",
    certificatePath: "/run/secrets/miso-client.crt",
    privateKeyPath: "/run/secrets/miso-client.key",
  },
};

const client = new MisoClient(config);
try {
  const roles = await client.requestWithAuthStrategy(
    "GET",
    "/api/v1/auth/roles",
    {
      methods: ["client-token"],
    },
  );
  // Use the resulting roles.
} finally {
  await client.disconnect();
}
```

In managed mode the existing `client-token` strategy selects the workload
principal. The SDK acquires a certificate-bound bearer from Keycloak and presents
it with the same certificate to the configured Miso HTTPS receiver. The SDK
renews tokens before expiry and reloads the files when deployment rotates the
certificate or key. User calls continue to supply their explicit bearer. Each
request selects a single principal, and a failure never switches credential
modes. Miso evaluates the workload's RBAC using the verified application and
environment binding. This SDK sends no tenant selector.

With `managedIdentity` absent or false, existing callers use legacy authentication.
Keep this server configuration out of browser code. Use
[managed bootstrap](application-bootstrap.md#managed-identity-bootstrap) when the
service also needs application configuration at startup.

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
reuse the configured public CA trust without reading or presenting the workload
certificate or private key.
