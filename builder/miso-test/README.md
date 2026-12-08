# Miso Test Builder

Build, run, and deploy Miso Test using `@aifabrix/builder`.

**Miso Test** is a production-ready demonstration application that showcases all DataClient capabilities from the AI Fabrix Miso Client SDK. It provides a comprehensive interactive demo UI for testing authentication, HTTP methods, caching, retry logic, interceptors, metrics, audit logging, and error handling.

---

## Quick Start

### 1. Install

```bash
pnpm add -g @aifabrix/builder
```

### 2. First Time Setup

```bash
# Check your environment
aifabrix doctor

# Login to controller
aifabrix login --method device --environment dev --controller http://localhost:3110

# Register your application (gets you credentials automatically)
aifabrix app register miso-test
```

### 3. Build & Run Locally

```bash
# Build the Docker image
aifabrix build miso-test

# Generate environment variables
aifabrix resolve miso-test

# Run locally
aifabrix run miso-test
```

**Access your app:** <http://localhost:3083>

**View logs:**

```bash
docker logs aifabrix-miso-test -f
```

**Stop:**

```bash
aifabrix down miso-test
# aifabrix down miso-test --volumes   # also remove data volume
```

### 4. Deploy to Azure

```bash
# Build with version tag
aifabrix build miso-test --tag v1.0.0

# Push to registry
aifabrix push miso-test --registry myacr.azurecr.io --tag "v1.0.0,latest"

# Deploy to miso-controller
aifabrix deploy miso-test --controller http://localhost:3110 --environment miso
```

---

## Managed identity and browser sign-in

Build from the SDK repository root so Builder uses the repository context and
`builder/miso-test/Dockerfile`. The image serves the real demo UI from `server/public`
and starts the Express server from `server/`'s compiled output.

The template selects `MISO_AUTH_MODE=managed`. Before starting it, provision
`miso-test` as a managed application in Miso and use Builder to mount its own signing
key at `/mnt/miso-key/signing-key.pem`, readable only by the container's Node user.
Resolve `MISO_CLIENTID` to the registered key-client ID. Register the exact public app URL,
including the final slash, as a browser redirect URI on Miso's public Keycloak client.
Builder resolves `MISO_APP_PUBLIC_URL` with `url://public`, the server and browser Miso URLs
with `url://miso-controller-public`, and the issuer with `url://keycloak-public`. `MISO_WEB_SERVER_URL`
is the browser's controller address. The app uses the
`/miso-test/*` front-door route and normalizes its resolved URL to a trailing slash for the
registered callback. For example, on DEV03 use `https://dev03.aifabrix.dev/miso-test/`.
Keep the controller and issuer paths supplied by Builder, such as `/miso` and `/auth`.

After startup, the demo reports its healthy status, public and internal URLs, and
listening port through the SDK's `updateMyApplicationStatus` method. Miso stores
the application URLs. The Keycloak browser client has its own redirect allowlist.

For a source reload, build the SDK and demo first. After managed enrollment, run
`aifabrix run miso-test --reload` from the SDK repository root. Builder mounts that
checkout at `/app` and starts the compiled Express server in `/app/server`. This replaces
the scaffold command and applies the demo's front-door route.

Check `/miso-test/api/demo/auth` after the reload. It should return JSON for the demo.
If it returns the Miso HTML with assets under `/miso/assets/`, the ingress is still
serving the Miso Controller at the demo URL.

The demo shows the outcome of server sign-in and role discovery separately from the browser
user session. The browser uses Miso's public S256 PKCE flow and HttpOnly session cookie.
For legacy testing, unset the managed mode and configure the existing legacy credentials.
Miso manages the controller's allowed web origins and callback allowlist.

With Miso plan 359 deployed, run Builder as an authorized operator to register this app's
signing key. The key client is enrolled alongside the legacy secret client.

Set the Builder secret `miso-test-controller-client-id` to the controller client ID
configured in Miso for the target installation. Builder resolves it as `KEYCLOAK_CLIENT_ID`.
Keycloak uses that ID as the managed access token audience, which the SDK verifies
before making its first controller request.

On DEV03, the controller client ID is `miso-controller`:

```bash
printf '%s\n' miso-controller | aifabrix secret set miso-test-controller-client-id --stdin
```

---

## Reference

### Common Commands

```bash
# Development
aifabrix build miso-test                        # Build app
aifabrix run miso-test                          # Run locally
aifabrix down miso-test [--volumes]             # Stop app (optionally remove volume)
aifabrix dockerfile miso-test --force           # Generate Dockerfile
aifabrix resolve miso-test                      # Generate .env file

# Deployment
aifabrix json miso-test                         # Preview deployment JSON
aifabrix genkey miso-test                       # Generate deployment key
aifabrix push miso-test --registry myacr.azurecr.io # Push to ACR
aifabrix deploy miso-test --controller <url>    # Deploy to Azure

# Management
aifabrix app register miso-test
aifabrix app list
aifabrix app rotate-secret miso-test

# Utilities
aifabrix doctor                                   # Check environment
aifabrix login --method device  # Login
aifabrix --help                                   # Get help
```

### Build Options

```bash
aifabrix build miso-test --tag v1.0.0           # Custom tag
aifabrix build miso-test --force-template       # Force template regeneration
aifabrix build miso-test --language typescript  # Override language detection
```

### Run Options

```bash
aifabrix run miso-test --port 3083          # Custom port
aifabrix run miso-test --debug                  # Debug output
```

### Push Options

```bash
aifabrix push miso-test --registry myacr.azurecr.io --tag v1.0.0
aifabrix push miso-test --registry myacr.azurecr.io --tag "v1.0.0,latest,stable"
```

### Deploy Options

```bash
aifabrix deploy miso-test --controller <url>
aifabrix deploy miso-test --controller <url> --no-poll
```

### Login Methods

```bash
# Device code flow
aifabrix login --method device

# Credentials (reads from secrets.local.yaml)
aifabrix login --method credentials --app miso-test

# Explicit credentials
aifabrix login --method credentials --app miso-test --client-id $CLIENT_ID --client-secret $CLIENT_SECRET
```

### Configuration

Set overrides in `~/.aifabrix/config.yaml`:

```yaml
aifabrix-home: "/custom/path"
aifabrix-secrets: "/path/to/secrets.yaml"
```

---

## Troubleshooting

- **"Docker not running"** → Start Docker Desktop
- **"Not logged in"** → Run `aifabrix login` first
- **"Port already in use"** → Use `--port` flag or change `port` in `variables.yaml` (default: 3083)
- **"Authentication failed"** → Run `aifabrix login` again
- **"Build fails"** → Check Docker is running and `aifabrix-secrets` in `config.yaml` is configured correctly
- **"Can't connect"** → Verify infrastructure is running

**Regenerate files:**

```bash
aifabrix resolve miso-test --force
aifabrix json miso-test
aifabrix genkey miso-test
```

---

## Prerequisites

- `@aifabrix/builder` installed globally
- Docker Desktop running
- Azure CLI installed (for push command)
- Authenticated with controller (for deploy command)
- Authentication/RBAC configured

---

**Application**: miso-test | **Port**: 3083 | **Registry**: myacr.azurecr.io | **Image**: aifabrix/miso-test:latest

---

## Application Features

The Miso Test application demonstrates:

- **Authentication** - `isAuthenticated()`, `redirectToLogin()`, `logout()`, `getEnvironmentToken()`, `getClientTokenInfo()`
- **HTTP Methods** - `get()`, `post()`, `put()`, `patch()`, `delete()` with full CRUD operations
- **Caching** - Cache configuration, `clearCache()`, custom TTL
- **Retry Logic** - Automatic retry with exponential backoff
- **Interceptors** - Request, response, and error interceptors
- **Metrics** - Request metrics tracking (`getMetrics()`)
- **Audit Logging** - ISO 27001 compliant audit logging
- **Error Handling** - Network errors, timeouts, API errors

See `server/README.md` for detailed documentation about the application.

## SDK encryption E2E tests

Use this application for the live SDK encryption checks:

```bash
aifabrix resolve miso-test --fresh --json
pnpm run build:silent
pnpm run test:encryption:live --credentials-file builder/miso-test/.env \
  --controller-url https://dev01.aifabrix.dev/miso
```

The URL above is the current dev01 Builder controller. Use the same installation
that owns the resolved credentials and encryption key. The harness checks local
and managed authentication, encrypt/decrypt round trips, wrong-key rejection,
safe diagnostics and recovery. Safe evidence is written to
`.temp/plan-validation/68.0/`.

For reproducible local HTTP fixture tests, run `pnpm run test:e2e` after building.
See [manual test instructions](../../tests/manual/README.md#live-encryption) for
configuration, storage cleanup and evidence requirements.
