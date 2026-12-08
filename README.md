# AI Fabrix Miso Client SDK

Managed identity migration: the SDK now supports ES256 `private_key_jwt` alongside the existing
client ID/secret path. Select `managedIdentity: true` explicitly; Miso removes legacy support
before a later SDK cleanup. See [authentication](docs/authentication.md#server-managed-identity).

[![npm version](https://img.shields.io/npm/v/%40aifabrix%2Fmiso-client.svg)](https://www.npmjs.com/package/%40aifabrix%2Fmiso-client)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

The **AI Fabrix Miso Client SDK** provides authentication, authorization, and logging for applications integrated with the AI Fabrix platform.

## ✨ Benefits

### 🔐 Enterprise Security

**SSO and Federated Identity**

- Single Sign-On (SSO) with Keycloak
- OAuth 2.0 and OpenID Connect (OIDC) support
- Multi-factor authentication (MFA) ready
- Social login integration (Google, Microsoft, etc.)

**Centralized Access Control**

- Role-based access control (RBAC)
- Fine-grained permissions
- Dynamic policy enforcement
- Attribute-based access control (ABAC)

**API Security**

- JWT token validation
- API key authentication
- Token revocation support
- Secure token storage
- Data encryption/decryption (AES-256-GCM)
- **Authenticated redirect validation**: Login redirect URLs are validated server-side against registered app domains. All redirect requests require valid client credentials, preventing open redirect attacks and making it very difficult to use wrong redirect URLs.

### 📊 Compliance & Audit

**ISO 27001 Compliance**

- Comprehensive audit trails for all user actions
- Data access logging and monitoring
- Security event tracking
- Accountability and non-repudiation

**Regulatory Compliance**

- GDPR-ready data protection
- HIPAA-compliant audit logging
- SOC 2 audit trail requirements
- Industry-standard security controls

**Audit Capabilities**

- Real-time audit event logging
- Immutable audit records
- Forensic analysis support
- Compliance reporting automation

**HTTP Request Audit (ISO 27001 Compliant)**

- Automatic audit logging for all HTTP requests
- Sensitive data masking (passwords, tokens, PII, financial data)
- Configurable sensitive fields via JSON configuration
- Debug logging with automatic data protection
- Request/response metadata capture
- User context extraction from JWT tokens

### ⚡ Performance & Scalability

**Intelligent Caching**

- Redis-based role and permission caching
- Generic cache service with Redis and in-memory fallback
- Configurable cache TTL (default: 15 minutes)
- Automatic cache invalidation
- Fallback to controller when Redis unavailable

**High Availability**

- Automatic failover to controller
- Redundant infrastructure support
- Load balancing compatible
- Zero-downtime deployments

**Optimized Network**

- Efficient API calls with caching
- Batch operations support
- Connection pooling
- Minimal latency

### 🛠️ Developer Experience

**Easy Integration**

- Progressive activation (6-step setup)
- Works with any framework (Express, Next.js, NestJS, Fastify)
- TypeScript-first with full type definitions
- Browser and Node.js support
- **DataClient Browser Wrapper** - Enhanced HTTP client for React/Vue/Angular with ISO 27001 audit logging, caching, retry logic, and more

**Flexible Configuration**

- Environment-based configuration
- Support for dev, test, and production environments
- Docker and Kubernetes ready
- CI/CD friendly

**Observability**

- Centralized logging with correlation IDs
- Performance tracking and metrics
- Error tracking and debugging
- Health monitoring

---

## 🚀 Quick Start

Get your application secured in 30 seconds.

Requires Node.js 24 or newer. This repository develops and validates the SDK on
Node.js 24.

### Step 1: Install

```bash
pnpm add @aifabrix/miso-client
```

### Step 2: Create `.env`

```bash
MISO_CLIENTID=ctrl-dev-my-app
MISO_CLIENTSECRET=your-secret
MISO_CONTROLLER_URL=http://localhost:3000
REDIS_HOST=localhost
```

→ [Environment configuration example](examples/env-config-example.ts)

### Step 3: Use It

```typescript
import { MisoClient, loadConfig } from "@aifabrix/miso-client";

const client = new MisoClient(loadConfig());
await client.initialize();

const isValid = await client.auth.validateToken(token);
```

**That's it!** You now have authentication, roles, and logging.

→ [Quick start](docs/quick-start.md) · [Configuration](docs/configuration.md)

### Browser/Frontend Usage (DataClient)

For React, Vue, Angular, or other front-end applications, use **DataClient** - a browser-compatible HTTP client wrapper with ISO 27001 audit logging, caching, retry logic, and more:

**⚠️ Security Warning:** Never expose `clientSecret` in browser/client-side code. Use the Server-Provided Client Token Pattern instead.

```typescript
import { DataClient } from "@aifabrix/miso-client";

// Server provides client token (from initial page load or API endpoint)
const initialClientToken = window.INITIAL_CLIENT_TOKEN; // From server
const tokenExpiresAt = window.INITIAL_CLIENT_TOKEN_EXPIRES_AT;

// Browser-safe configuration WITHOUT clientSecret
const dataClient = new DataClient({
  baseUrl: "https://api.example.com",
  misoConfig: {
    controllerUrl: "https://controller.aifabrix.ai",
    clientId: "ctrl-dev-my-app",
    // ❌ DO NOT include clientSecret in browser code

    // ✅ Use server-provided token
    clientToken: initialClientToken,
    clientTokenExpiresAt: tokenExpiresAt,

    // ✅ Refresh callback calls your server endpoint
    onClientTokenRefresh: async () => {
      const response = await fetch("/api/client-token", {
        credentials: "include", // Include cookies for auth
      });
      return await response.json(); // { token: string, expiresIn: number }
    },
  },
});

// Make authenticated requests with automatic audit logging
const users = await dataClient.get("/api/users");
const newUser = await dataClient.post("/api/users", { name: "John" });

// OAuth callback is automatically handled on initialization
// Token is extracted from URL hash fragment (#token=...) and stored securely
// Hash fragment is immediately removed from URL (< 100ms) for security

// Browser-session lifecycle (periodic + 401 recovery)
const dataClientWithRefresh = new DataClient({
  baseUrl: "https://api.example.com",
  misoConfig: {/* ... */},
  browserSession: {
    restore: async () => {
      const response = await fetch("/api/v1/auth/session", {
        credentials: "include",
      });
      return response.ok
        ? { ok: true, auth: { kind: "cookie" } }
        : {
            ok: false,
            reason: response.status === 401 ? "unauthorized" : "server",
            status: response.status,
          };
    },
    periodicRefreshIntervalMs: 240000,
  },
});
```

Await `dataClientWithRefresh.dispose()` before server logout, reset, or replacement.
Use `recoverBrowserSession("manual")` for an explicit touch; do not call lifecycle
transport callbacks directly.

Final browser token contract:

- browser user access-token state is runtime-memory-only (no JS-readable persistent token storage dependency)
- `tokenKeys` are cleanup aliases only (for stale-key removal), not runtime browser token sources
- browser refresh/session flow supports cookie-first `/api/v1/auth/session` and `/api/v1/auth/refresh` (no required frontend `refreshToken` JSON payload)
- recovery uses one in-memory four-minute schedule per active DataClient; user
  activity remains application-owned and creates no SDK auth HTTP
- the supported lifecycle guarantee is one active authenticated browser tab

→ [DataClient](docs/dataclient.md) · [Backend client token](docs/backend-client-token.md)

---

### Infrastructure Setup

**First time?** You'll need Keycloak and Miso Controller running.

Use the [AI Fabrix Builder](https://github.com/esystemsdev/aifabrix-builder) (see repository docs for Quick Start):

```bash
# Start infrastructure (Postgres, Redis)
aifabrix up

# Install Keycloak for authentication
aifabrix create keycloak --port 8082 --database --template platform
aifabrix build keycloak
aifabrix run keycloak

# Install Miso Controller
aifabrix create miso-controller --port 3000 --database --redis --template platform
aifabrix build miso-controller
aifabrix run miso-controller
```

→ [Infrastructure Guide](https://github.com/esystemsdev/aifabrix-builder) (see repository docs)

**Already have Keycloak and Controller?** Use the Quick Start above.

---

## 🔍 How It Works

**What happens:** Your app validates user tokens from Keycloak.

```typescript
import { MisoClient, loadConfig } from "@aifabrix/miso-client";

// Create client (loads from .env automatically)
const client = new MisoClient(loadConfig());
await client.initialize();

// Get token from request (helper method)
const token = client.getToken(req);

if (token) {
  const isValid = await client.validateToken(token);
  if (isValid) {
    const user = await client.getUser(token);
    console.log("User:", user);
  }
}
```

**Where to get tokens?** Users authenticate via Keycloak, then your app receives JWTs in the `Authorization` header.

**Client token only:** All controller API calls use only the `x-client-token` header for client authentication. The token is sent **only to the controller origin**: requests to any other host (LLM providers, CRMs, webhooks) go out on a credential-free transport with exactly the headers you pass, minus any SDK credential header. Obtain the client token via config (`clientToken`/`clientTokenExpiresAt`) or a callback (`onClientTokenRefresh`), e.g. from your app backend or a dedicated token service. In browser flows, keep client-token material runtime-memory-only (no `localStorage` persistence). Do not send client id/secret to the controller for normal APIs.

**User token exchange:** To exchange an external token for a Keycloak token, use `exchangeUserToken`. The controller validates the external token and returns the Keycloak token and a `tokenExchanged` flag. Protected endpoints may also return the effective token in response headers (`X-Auth-Token`, `X-Token-Exchanged`).

```typescript
// Exchange external token for Keycloak token
const result = await client.exchangeUserToken(externalToken);
// result.data.accessToken - use as Bearer token for controller calls
// result.data.tokenExchanged - true if controller exchanged the token
```

→ [Complete authentication example](examples/step-3-authentication.ts)  
→ [Quick start example](examples/usage.ts)

---

### Step 4: Activate RBAC (Roles)

**What happens:** Check user roles to control access. Roles are cached in Redis for performance. Token validation is also cached (15-minute TTL) to reduce API calls.

```typescript
import { MisoClient, loadConfig } from "@aifabrix/miso-client";

// Build on Step 3 - add Redis in .env file
const client = new MisoClient(loadConfig());
await client.initialize();

const token = client.getToken(req);

// Check if user has role
const isAdmin = await client.hasRole(token, "admin");
const roles = await client.getRoles(token);

// Gate features by role
if (isAdmin) {
  // Show admin panel
}
```

**Pro tip:** Without Redis, checks go to the controller. Add Redis to cache role lookups (15-minute default TTL).

→ [Complete RBAC example](examples/step-4-rbac.ts)  
→ [AI Fabrix Builder](https://github.com/esystemsdev/aifabrix-builder) (Quick Start in repository docs)

---

### Step 5: Activate Logging

**What happens:** Application logs are sent to the Miso Controller with client token authentication.

**Basic Logging:**

```typescript
import { MisoClient, loadConfig } from "@aifabrix/miso-client";

// Client token is automatically managed - no API key needed
const client = new MisoClient(loadConfig());
await client.initialize();

const token = client.getToken(req);
const user = await client.getUser(token);

// Log messages
await client.log.info("User accessed dashboard", { userId: user?.id });
await client.log.error("Operation failed", { error: err.message });
await client.log.warn("Unusual activity", { details: "..." });
```

**Fluent API with Request Context (Express):**

```typescript
import { Request } from "express";

// Auto-extract context from Express Request
app.get("/api/users", async (req: Request, res) => {
  await client.log.withRequest(req).info("Users list accessed");
  // Automatically includes: IP, method, path, userAgent, correlationId, userId
});
```

**Indexed Context for Fast Queries:**

```typescript
import { extractLoggingContext } from "@aifabrix/miso-client";

const logContext = extractLoggingContext({
  source: {
    key: "datasource-1",
    displayName: "PostgreSQL DB",
    externalSystem: { key: "system-1", displayName: "External API" },
  },
  record: { key: "record-123", displayName: "User Profile" },
});

await client.log
  .withIndexedContext(logContext)
  .withContext({ correlationId, userId })
  .error("Sync failed");
```

**What happens to logs?** They're sent to the Miso Controller for centralized monitoring and analysis. Client token is automatically included. Indexed context fields enable fast database queries for observability and compliance.

**Event Emission Mode:** When embedding the SDK directly in your own application, enable `emitEvents = true` to receive logs as Node.js events instead of HTTP calls:

```typescript
const client = new MisoClient({
  ...loadConfig(),
  emitEvents: true, // Enable event emission mode
});

// Listen to log events
client.log.on("log", (logEntry: LogEntry) => {
  // Save directly to DB without HTTP
  db.saveLog(logEntry);
});
```

→ [Complete logging example](examples/step-5-logging.ts)  
→ [Event emission mode example](examples/event-emission-mode.example.ts)  
→ [Audit and logging](docs/audit-and-logging.md) · [Configuration](docs/configuration.md)

---

### Step 6: Activate Audit

**What happens:** Create audit trails for compliance and security monitoring.

```typescript
import { MisoClient, loadConfig } from "@aifabrix/miso-client";

// Complete configuration (all in .env)
const client = new MisoClient(loadConfig());
await client.initialize();

const token = client.getToken(req);
const isValid = await client.validateToken(token);
const canEdit = await client.hasPermission(token, "edit:content");
const user = await client.getUser(token);

// Audit: User actions
await client.log.audit("user.login", "authentication", {
  userId: user?.id,
  ip: req.ip,
  userAgent: req.headers["user-agent"],
});

// Audit: Content changes
await client.log.audit("post.created", "content", {
  userId: user?.id,
  postId: "post-123",
  postTitle: req.body.title,
});

// Audit: Permission checks
await client.log.audit("access.denied", "authorization", {
  userId: user?.id,
  requiredPermission: "edit:content",
  resource: "posts",
});
```

**What to audit:** Login/logout, permission checks, content creation/deletion, role changes, sensitive operations.

→ [Complete audit example](examples/step-6-audit.ts)  
→ [Quick start](docs/quick-start.md) · [Errors](docs/errors.md)

---

### Step 6.5: HTTP Request Audit (ISO 27001)

**What happens:** All HTTP requests are automatically audited with sensitive data masking for ISO 27001 compliance.

```typescript
import { MisoClient, loadConfig } from "@aifabrix/miso-client";

const client = new MisoClient(loadConfig());
await client.initialize();

// HTTP requests are automatically audited
// - All requests/responses are logged with masked sensitive data
// - User context is extracted from JWT tokens
// - Request/response metadata (duration, size, status codes) is captured
// - Sensitive fields (passwords, tokens, PII, financial data) are automatically masked

// No additional code needed - works automatically!
const user = await client.getUser(token);
// This HTTP request is automatically audited with ISO 27001 compliance
```

**Configuration (Optional):**

```bash
# Add to .env for custom sensitive fields configuration
MISO_SENSITIVE_FIELDS_CONFIG=/path/to/sensitive-fields.config.json
```

**Built-in Performance Optimizations:**
The SDK automatically optimizes audit logging performance:

- Automatic response body truncation for large payloads
- Optimized masking operations with intelligent size-based processing
- Batch logging to minimize network overhead
- Configurable audit levels for performance tuning: `minimal`, `standard`, `detailed` (default), `full`
- Fast path optimizations for small requests
- Parallel processing for improved throughput

**Performance Configuration:**

```typescript
const client = new MisoClient({
  ...loadConfig(),
  audit: {
    level: "standard", // Light masking, good performance
    batchSize: 20, // Batch 20 logs per request
    maxResponseSize: 10000, // Truncate large responses
  },
});
```

**What gets audited:**

- All HTTP requests to the controller
- Request/response metadata (method, URL, status, duration, size)
- User context (extracted from JWT tokens)
- Sensitive data is automatically masked (passwords, tokens, PII, credit cards, etc.)

**ISO 27001 Compliance:**

- Automatic sensitive data masking before logging
- Configurable sensitive field patterns
- Audit trail for all API communications
- Data protection controls enforced
- Optimized performance without compromising compliance

→ [Configuration](docs/configuration.md) · [Audit and logging](docs/audit-and-logging.md)

→ [Custom sensitive fields example](examples/custom-sensitive-fields.example.ts)  
→ [Sensitive fields config example](examples/sensitive-fields-config.example.json)

---

### Step 7: Encryption & Caching

**What happens:** Use encryption for sensitive data and generic caching for improved performance.

```typescript
import { MisoClient, loadConfig } from "@aifabrix/miso-client";

const client = new MisoClient(loadConfig());
await client.initialize();

// Encryption (requires ENCRYPTION_KEY in .env or config.encryptionKey)
if (client.encryption) {
  const encrypted = client.encryption.encrypt("sensitive-data");
  const decrypted = client.encryption.decrypt(encrypted);
  console.log("Decrypted:", decrypted);
}

// Generic caching (automatically uses Redis if available, falls back to memory)
await client.cache.set("user:123", { name: "John", age: 30 }, 600); // 10 minutes TTL
const user = await client.cache.get<{ name: string; age: number }>("user:123");
if (user) {
  console.log("Cached user:", user);
}
```

**Configuration:**

```bash
# Add to .env
ENCRYPTION_KEY=your-32-byte-encryption-key
```

→ [Complete encryption & caching example](examples/step-7-encryption-cache.ts)  
→ [Encryption](docs/encryption.md) · [Redis](docs/redis.md)

---

### Step 8: Pagination, Filter, and Sort Utilities

**What happens:** Use reusable utilities for pagination, filtering, and sorting following enterprise application best practices and industry standards (ISO 27001 compliant).

```typescript
import {
  FilterBuilder,
  parsePaginationParams,
  parseSortParams,
  buildQueryString,
  createPaginatedListResponse,
} from "@aifabrix/miso-client";

const client = new MisoClient(loadConfig());
await client.initialize();

// Dynamic filter building (FilterBuilder)
const filterBuilder = new FilterBuilder()
  .add("status", "eq", "active")
  .add("region", "in", ["eu", "us"])
  .add("created_at", "gte", "2024-01-01");

const queryString = filterBuilder.toQueryString();
// Returns: "filter=status:eq:active&filter=region:in:eu,us&filter=created_at:gte:2024-01-01"

// Parse pagination from query string
const { currentPage, pageSize } = parsePaginationParams({
  page: "1",
  page_size: "25",
});

// Parse sort from query string
const sortOptions = parseSortParams({ sort: "-updated_at" });

// Build complete query
const completeQuery = buildQueryString({
  filters: filterBuilder.build(),
  sort: ["-updated_at"],
  page: currentPage,
  pageSize: pageSize,
});

// Create paginated response
const response = createPaginatedListResponse(
  items,
  120, // totalItems
  1, // currentPage
  25, // pageSize
  "application", // type
);
```

**Note:** All utilities use **camelCase** naming conventions following TypeScript best practices (`currentPage`, `pageSize`, `statusCode`, etc.), ensuring consistency and ISO 27001 compliance.

**Pro tip:** These utilities are business-logic-free and reusable across applications. Perfect for building query strings, parsing API responses, and testing with mocks. Designed following enterprise best practices for maintainability and compliance.

#### Remember filters between page visits

Create one vanilla Zustand store for each user and page. The store persists only
the query and restores it when the page is opened again:

```typescript
import type { FilterQuery } from "@aifabrix/miso-client";
import { createRememberedFilterStore } from "@aifabrix/miso-client/filter-store";

interface ConnectedSystemsQuery extends FilterQuery {
  search: string;
  formFilters: {
    status: string[];
  };
}

export function createConnectedSystemsFilterStore(userId: string) {
  return createRememberedFilterStore<ConnectedSystemsQuery>({
    appId: "dataplane",
    userId,
    pageId: "connected-systems",
    initialQuery: {
      search: "",
      formFilters: { status: [] },
      filters: [],
      sort: ["name"],
      page: 1,
      pageSize: 25,
    },
  });
}
```

The returned store is framework-independent. A React page can subscribe with
Zustand's `useStore` and must keep one store instance for each scope:

```typescript
import { useMemo } from "react";
import { useStore } from "zustand";

const filterStore = useMemo(
  () => createConnectedSystemsFilterStore(userId),
  [userId],
);
const query = useStore(filterStore, (state) => state.query);
const patchQuery = useStore(filterStore, (state) => state.patchQuery);
```

Use `setQuery`, `patchQuery`, `setFilters`, `setSort`, `setPage`,
`setPageSize`, or `reset` to update shared state. Pass `version` and `migrate`
when changing a persisted query schema, or provide a custom Zustand
`StateStorage` to use `sessionStorage` or another backend.

Persisted queries must be JSON-serializable. Never include access tokens, client
credentials, secrets, or sensitive personal data in the query or scope
identifiers. API responses are not cached; the application should reload data
from the restored query.

→ [Pagination, filter, sorting](docs/pagination-filter-sorting.md)

---

### Step 8.5: Locale Datetime Formatting

**What happens:** Use a shared SDK utility to display date/time values consistently across UI apps while respecting browser locale and timezone.

```typescript
import {
  formatDateTime,
  formatDate,
  formatTime,
  createDateTimeFormatter,
  formatLogDateTimeUtcFixed,
  parseIsoTimestampMs,
} from "@aifabrix/miso-client";

const value = "2026-07-21T13:20:36.123Z";

const dateTimeDisplay = formatDateTime(value); // runtime locale + runtime timezone
const dateDisplay = formatDate(value, { dateFormat: "long" });
const timeDisplay = formatTime(value, {
  includeSeconds: true,
  use24Hour: true,
});

const renderDateTime = createDateTimeFormatter({
  locale: "en-GB",
  timeZone: "UTC",
  includeSeconds: true,
  use24Hour: true,
});
const rowDateTime = renderDateTime(value);

// Deterministic UTC log/audit format
const logDateTime = formatLogDateTimeUtcFixed(value); // "21/07/2026, 13:20:36"

// Epoch milliseconds parsing with safe fallback
const timestampMs = parseIsoTimestampMs(value); // number, or 0 when empty/invalid
```

**Fallback behavior:**

- Empty values (`null`, `undefined`, empty string, `-`) return `-` by default
- Invalid non-empty strings return original trimmed value
- Invalid numeric/date values return fallback
- `parseIsoTimestampMs` returns `0` for empty/invalid values

→ [Datetime formatting](docs/datetime-formatting.md)

---

### Step 9: Express.js Utilities

**What happens:** Use Express-specific utilities for building REST APIs with standardized responses, error handling, and validation.

#### Installation

For Express.js applications, the SDK includes optional Express utilities:

```bash
pnpm add @aifabrix/miso-client express
```

#### Quick Start

```typescript
import express from "express";
import {
  injectResponseHelpers,
  asyncHandler,
  ValidationHelper,
  setErrorLogger,
  EncryptionUtil,
} from "@aifabrix/miso-client";

const app = express();

// Inject response helpers
app.use(injectResponseHelpers);

// Configure error logger (optional)
setErrorLogger({
  async logError(message, options) {
    console.error(message, options);
  },
});

// Use asyncHandler for automatic error handling
app.get(
  "/users/:id",
  asyncHandler(async (req, res) => {
    const user = await ValidationHelper.findOrFail(
      () => db.user.findById(req.params.id),
      "User",
      req.params.id,
    );
    res.success(user, "User retrieved");
  }),
);
```

#### Response Helpers

Standardized API response formatting:

```typescript
import { ResponseHelper } from "@aifabrix/miso-client";

// Success response (200)
return ResponseHelper.success(res, data, "Success message");

// Created response (201)
return ResponseHelper.created(res, newResource, "Resource created");

// Paginated response
return ResponseHelper.paginated(res, items, {
  currentPage: 1,
  pageSize: 20,
  totalItems: 100,
  type: "user",
});

// No content (204)
return ResponseHelper.noContent(res);

// Accepted (202)
return ResponseHelper.accepted(res, { jobId: "123" }, "Job queued");

// Or use injected methods on res object
res.success(user);
res.created(newPost);
res.paginated(users, meta);
res.noContent();
res.accepted(data);
```

#### Async Handler

Eliminates try-catch blocks in route handlers:

```typescript
import { asyncHandler } from "@aifabrix/miso-client";

// Automatic error handling
router.post(
  "/users",
  asyncHandler(async (req, res) => {
    const user = await userService.create(req.body);
    res.created(user, "User created");
  }),
);

// Named variant for better error messages
router.get(
  "/users/:id",
  asyncHandlerNamed("getUser", async (req, res) => {
    const user = await userService.findById(req.params.id);
    res.success(user);
  }),
);
```

#### Validation Helper

Common validation patterns:

```typescript
import { ValidationHelper } from "@aifabrix/miso-client";

// Find or throw 404
const user = await ValidationHelper.findOrFail(
  () => prisma.user.findUnique({ where: { id } }),
  "User",
  id,
);

// Ensure doesn't exist or throw 409
await ValidationHelper.ensureNotExists(
  () => prisma.user.findUnique({ where: { email } }),
  "User",
  email,
);

// Check ownership or admin role
ValidationHelper.ensureOwnershipOrAdmin(req, resourceUserId);

// Validate required fields
ValidationHelper.validateRequiredFields(data, ["name", "email"], "User");

// Validate string length
ValidationHelper.validateStringLength(password, "password", 8, 128);
```

#### Error Handling

RFC 7807 compliant error responses with optional custom logger:

```typescript
import { setErrorLogger } from "@aifabrix/miso-client";

// Configure during app initialization
setErrorLogger({
  async logError(message, options) {
    await yourLogger.error(message, options);
  },
});

// Errors are automatically handled by asyncHandler
// AppError is automatically converted to RFC 7807 format
```

#### Encryption

AES-256-GCM encryption for sensitive data:

```typescript
import { EncryptionUtil } from "@aifabrix/miso-client";

// Initialize once at startup (uses ENCRYPTION_KEY env var)
EncryptionUtil.initialize();

// Encrypt sensitive data
const encrypted = EncryptionUtil.encrypt("sensitive-data");

// Decrypt
const decrypted = EncryptionUtil.decrypt(encrypted);

// Generate new key (for setup)
const key = EncryptionUtil.generateKey();
console.log("ENCRYPTION_KEY=" + key);
```

#### Sort Utilities

Parse and apply sorting for API queries:

```typescript
import { parseSortParams, applySorting } from "@aifabrix/miso-client";

// Parse sort query parameters
const sortOptions = parseSortParams({ sort: ["-createdAt", "name"] });
// Returns: [{ field: 'createdAt', order: 'desc' }, { field: 'name', order: 'asc' }]

// Apply sorting to in-memory data (client-side)
const sortedData = applySorting(users, sortOptions);

// Or parse from Express request query
app.get("/users", (req, res) => {
  const sortOptions = parseSortParams(req.query);
  // Use sortOptions to build database query with Prisma/SQL
  const users = await prisma.user.findMany({
    orderBy: sortOptions.map((s) => ({ [s.field]: s.order })),
  });
  res.success(users);
});
```

**Note:** For large datasets, always sort at the database level. Use `applySorting()` only for small in-memory datasets or client-side sorting.

→ [Complete Express examples](examples/)  
→ [Quick start](docs/quick-start.md) · [Errors](docs/errors.md)

---

### Step 10: Multi-Authentication Strategy

**What happens:** Configure flexible authentication methods with priority-based fallback for advanced authentication scenarios.

```typescript
import { MisoClient, loadConfig } from "@aifabrix/miso-client";

const client = new MisoClient(loadConfig());
await client.initialize();

// Global strategy configuration
const client = new MisoClient({
  ...loadConfig(),
  authStrategy: {
    methods: ["bearer", "client-token", "client-credentials"],
  },
});

// Per-request strategy override
const strategy = client.createAuthStrategy(
  ["bearer", "api-key"],
  "token-123",
  "api-key-456",
);
await client.getRoles(token, strategy);

// Using requestWithAuthStrategy for custom requests
await client.requestWithAuthStrategy("GET", "/api/data", {
  methods: ["client-token"],
});

// Get default strategy
const defaultStrategy = client.getDefaultAuthStrategy(token);
// Returns: { methods: ['bearer', 'client-token'], bearerToken: token }
```

**Supported Authentication Methods:**

- `bearer` - Bearer token authentication (Authorization: Bearer <token>)
- `client-token` - Client token authentication (x-client-token header)
- `client-credentials` - Client credentials authentication (x-client-id and x-client-secret headers)
- `api-key` - API key authentication (Authorization: Bearer <api-key>)

**Priority-Based Fallback:** Methods are tried in the order specified in the strategy array until one succeeds.

**Environment Variable Configuration:**

```bash
MISO_AUTH_STRATEGY=bearer,client-token,api-key
MISO_BEARER_TOKEN=optional-bearer-token
MISO_API_KEY=optional-api-key
```

**Backward Compatibility:** All existing code continues to work without changes. If no strategy is specified, defaults to `['bearer', 'client-token']` (existing behavior).

→ [Authentication](docs/authentication.md)

---

## 🔧 Configuration

```typescript
interface MisoClientConfig {
  controllerUrl: string; // Required: Controller URL
  clientId: string; // Required: Client ID (e.g., 'ctrl-dev-my-app')
  clientSecret: string; // Required: Client secret
  redis?: RedisConfig; // Optional: For caching
  logLevel?: "debug" | "info" | "warn" | "error";
  encryptionKey?: string; // Optional: Encryption key (or use ENCRYPTION_KEY env var)
  sensitiveFieldsConfig?: string; // Optional: Path to ISO 27001 sensitive fields config JSON
  emitEvents?: boolean; // Optional: Emit log events instead of HTTP/Redis (for direct SDK embedding)
  authStrategy?: AuthStrategy; // Optional: Default authentication strategy
  cache?: {
    roleTTL?: number; // Role cache TTL (default: 900s)
    permissionTTL?: number; // Permission cache TTL (default: 900s)
    tokenValidationTTL?: number; // Token validation cache TTL (default: 900s)
  };
  audit?: AuditConfig; // Optional: Audit logging configuration
}

interface AuthStrategy {
  methods: ("bearer" | "client-token" | "client-credentials" | "api-key")[];
  bearerToken?: string; // Optional: Bearer token for bearer authentication
  apiKey?: string; // Optional: API key for api-key authentication
}
```

**Recommended:** Use `loadConfig()` to load from `.env` file automatically.

→ [Configuration](docs/configuration.md)

---

## 📚 Documentation

- **[Docs index](docs/README.md)** – What to read when
- **[Quick start](docs/quick-start.md)** – Install, .env, init, validate + getUser
- **[Backend client token](docs/backend-client-token.md)** – One route for frontend token
- **[Authentication](docs/authentication.md)** · **[Authorization](docs/authorization.md)** · **[Audit and logging](docs/audit-and-logging.md)** · **[Errors](docs/errors.md)** · **[Redis](docs/redis.md)** · **[Pagination/filter/sort](docs/pagination-filter-sorting.md)** · **[Encryption](docs/encryption.md)**
- **[Datetime formatting](docs/datetime-formatting.md)** - Locale-aware datetime display for UI apps
- **[Configuration](docs/configuration.md)** · **[DataClient](docs/dataclient.md)** · **[Troubleshooting](docs/troubleshooting.md)**
- **[Examples](docs/examples/README.md)** – Testing and minimal examples

---

## 🏗️ Architecture

The SDK consists of five core services:

- **AuthService** - Token validation and user authentication
- **RoleService** - Role management with Redis caching
- **PermissionService** - Fine-grained permissions
- **LoggerService** - Centralized logging with API key authentication
- **RedisService** - Caching and queue management (optional)

→ [Docs index](docs/README.md)

### CI runtime validation

Pull requests and pushes to `main` run the required Node.js 24 SDK checks and the
Node.js 24 server/browser demo. Superseded validation is cancelled only for a
newer run of the same pull request; `main` pushes and manual workflow runs remain
independent. Publishing continues through the separate release workflow.

---

## 🌐 Setup Your Application

**First time setup?** Use the AI Fabrix Builder:

1. **Create your app:**

   ```bash
   aifabrix create myapp --port 3000 --database --language typescript
   ```

2. **Login to controller:**

   ```bash
   aifabrix login
   ```

3. **Register your application:**

   ```bash
   aifabrix app register myapp --environment dev
   ```

4. **Start development** and then deploy to your container platform.

→ [Full Quick Start Guide](https://github.com/esystemsdev/aifabrix-builder) (see repository docs)

---

## 💡 Next Steps

### Learn More

- [Quick start](docs/quick-start.md) · [Authentication](docs/authentication.md) · [Errors](docs/errors.md) · [DataClient](docs/dataclient.md)

### Common Tasks

**Add authentication middleware:**

```typescript
app.use(async (req, res, next) => {
  const token = client.getToken(req);
  if (token) {
    const isValid = await client.validateToken(token);
    if (isValid) {
      req.user = await client.getUser(token);
    }
  }
  next();
});
```

**Protect routes by role:**

```typescript
app.get("/admin", async (req, res) => {
  const token = client.getToken(req);
  if (!token) return res.status(401).json({ error: "Unauthorized" });

  const isAdmin = await client.hasRole(token, "admin");
  if (!isAdmin) return res.status(403).json({ error: "Forbidden" });

  // Admin only code
  res.json({ message: "Admin panel" });
});
```

**Use environment variables:**

```bash
MISO_CLIENTID=ctrl-dev-my-app
MISO_CLIENTSECRET=your-secret
MISO_CONTROLLER_URL=http://localhost:3000
REDIS_HOST=localhost
REDIS_PORT=6379
MISO_LOG_LEVEL=info
MISO_SENSITIVE_FIELDS_CONFIG=/path/to/sensitive-fields.config.json  # Optional: ISO 27001 config
MISO_EMIT_EVENTS=true  # Optional: Enable event emission mode (for direct SDK embedding)
MISO_AUTH_STRATEGY=bearer,client-token,api-key  # Optional: Authentication strategy (comma-separated)
MISO_BEARER_TOKEN=optional-bearer-token  # Optional: Default bearer token
MISO_API_KEY=optional-api-key  # Optional: Default API key
```

---

## 🐛 Troubleshooting

**"Cannot connect to controller"**  
→ Verify `controllerUrl` is correct and accessible  
→ Check network connectivity

**"Redis connection failed"**  
→ SDK falls back to controller-only mode (slower but works)  
→ Fix: `aifabrix up` to start Redis

**"Client token fetch failed"**  
→ Check `MISO_CLIENTID` and `MISO_CLIENTSECRET` are correct  
→ Verify credentials are configured in controller

**"Token validation fails"**  
→ Ensure Keycloak is running and configured correctly  
→ Verify token is from correct Keycloak instance

→ [More Help](docs/troubleshooting.md)

---

## 📦 Installation

```bash
pnpm add @aifabrix/miso-client
```

---

## 🔗 Links

- **GitHub Repository**: [https://github.com/esystemsdev/aifabrix-miso-client](https://github.com/esystemsdev/aifabrix-miso-client)
- **Builder Documentation**: [https://github.com/esystemsdev/aifabrix-builder](https://github.com/esystemsdev/aifabrix-builder)
- **Issues**: [https://github.com/esystemsdev/aifabrix-miso-client/issues](https://github.com/esystemsdev/aifabrix-miso-client/issues)

---

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](./LICENSE) file for details.

---

**Made with ❤️ by eSystems Nordic Ltd.**

### Optional server secrets initialization

Use `initSecrets()` from `@aifabrix/miso-client/bootstrap` for local or remote
configuration. Remote mode exchanges Miso client ID and secret for a client token,
then fetches application snapshots. See [the startup guide](docs/application-bootstrap.md).
