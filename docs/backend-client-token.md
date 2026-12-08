# Backend Client Token

Expose a client token to the frontend via one backend route. The frontend never sees `clientId` or `clientSecret`; it only receives a short-lived token and a refresh mechanism.

## Client token policy

The client token is sent **only to the controller origin**. `InternalHttpClient` classifies every request by target: a relative path or an absolute URL on `controllerUrl`, `controllerPrivateUrl` or `controllerPublicUrl` is a controller request and carries `x-client-token`; any other absolute URL is sent on a credential-free transport with exactly the headers the caller passed, minus any SDK credential header. A provider's 401 is returned as the provider's error and never touches the client token or the managed runtime.

## Why

- **Security:** `clientSecret` stays on the server. Browsers only get a token.
- **Compliance:** Aligns with “server-provided client token” pattern (same idea as the Python SDK).

## Environment variables

On the backend, ensure these are set (e.g. in `.env`):

```bash
MISO_CLIENTID=ctrl-dev-my-app
MISO_CLIENTSECRET=your-secret
MISO_CONTROLLER_URL=http://localhost:3000
```

Never expose `MISO_CLIENTSECRET` to the frontend.

## Backend: one route

Use the SDK helper to add a route that returns a client token (and optional DataClient config):

```typescript
import {
  MisoClient,
  loadConfig,
  createClientTokenEndpoint,
} from "@aifabrix/miso-client";

const client = new MisoClient(loadConfig());
await client.initialize();

app.get(
  "/api/client-token",
  createClientTokenEndpoint(client, {
    clientTokenUri: "/api/client-token",
    expiresIn: 1800,
  }),
);
```

Or return only token and expiry yourself:

```typescript
const token = await client.getEnvironmentToken();
res.json({ token, expiresIn: 1800 });
```

**Response shape:**

- `token` (string) – client token for `x-client-token` header
- `expiresIn` (number) – seconds until expiry
- `config` (optional) – DataClient config when using `createClientTokenEndpoint` with `includeConfig: true` (default)

The frontend uses this to call the controller (e.g. via DataClient) without ever having the secret.

## Frontend: one-liner setup

The frontend fetches config and token from your backend and uses DataClient for API calls:

```typescript
import { autoInitializeDataClient } from "@aifabrix/miso-client";

const dataClient = await autoInitializeDataClient({
  clientTokenUri: "/api/client-token",
});
// dataClient uses the backend route for token and refresh
```

Use the same path as your backend route (`/api/client-token`). DataClient will call it for the token and when refresh is needed.

See [dataclient.md](dataclient.md) for full DataClient options and [quick-start.md](quick-start.md) for minimal backend + frontend flow.

## Managed identity migration

This legacy browser helper remains available while consumers migrate. For a managed server,
the helper mints only from the app's unchanged secret client after origin validation; it never
returns the managed Bearer. The key client id's `-key` suffix selects its paired secret client
only in this explicit helper. Ordinary server calls keep using the managed path. Miso removes
legacy first after the platform gate; a later SDK release removes this helper. There is no rollback.
