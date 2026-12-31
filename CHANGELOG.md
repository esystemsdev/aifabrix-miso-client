# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Deprecated

- `extractClientTokenFromUrl`, `removeClientTokenFromUrl` and their option and location types
  are deprecated. Nothing puts a client token in an application URL any more. They work as
  before and are removed in the next major version.

## [5.6.0] - 2026-12-30

### Added

- Browser PKCE configuration returns the enabled sign-in providers when the Controller supplies
  them. Browser login accepts optional provider and silent sign-in selections.
- Silent sign-in reports a typed login-required result after validating and consuming the
  browser transaction, so the caller can show the interactive chooser.

## [5.5.0] - 2026-12-29

### Added

- `managedIdentityOptions.sign`: an optional caller-supplied signer for managed sign-in, for an
  application that keeps its own signing key. It signs each client assertion; the SDK sends it
  and never sees the key. Not together with `keyId`. A signer that fails or returns no assertion
  fails closed with `signing_key_unavailable`. Existing callers are unchanged.

## [5.4.1] - 2026-12-18

### Security

- The SDK's own development and test dependencies take the fixed versions of their open
  security alerts: follow-redirects 1.16.2, js-yaml 3.15.2, glob 14.0.6, qs 6.16.1,
  minimatch 11.0.8 and brace-expansion 5.1.4. The published package and its runtime
  dependency ranges are unchanged; an application resolves follow-redirects through axios.

## [5.4.0] - 2026-12-08

### Added

- Add opt-in ES256 `private_key_jwt` workload sign-in using an application-owned Docker key
  or Azure Key Vault signing through the application's managed identity.
- Add receiver JWT and policy verification, Express permission middleware, and scoped
  receiver clients.
- Add the browser PKCE entry point for Miso-managed user sessions.
- Add repository skills and sync commands for Cursor, Claude Code, and Codex.

### Changed

- Managed workloads now use Keycloak Bearer tokens without a client certificate. The v5.3.0
  managed certificate, key-path, CA, issuer and audience options are replaced. Existing
  managed callers must migrate to the provisioned signing key and Keycloak settings before
  upgrading.
- Grant signatures are checked before caching. The existing client ID/secret path and
  browser helper remain supported during migration.


## [5.3.0] - 2026-12-03

### Added

- Managed identity for server-side Node workloads, opt-in and off by default.
  Set `managedIdentity: true` with `managedIdentityOptions` (`issuerUrl`,
  `audience`, `certificatePath`, `privateKeyPath`, optional `caPath`); the
  existing `clientId` and `controllerUrl` are reused. The SDK obtains a
  certificate-bound OAuth bearer from the Keycloak issuer over mTLS and sends it
  to the controller instead of a client token or client secret.
- Bearer cache keyed by issuer, client, audience and certificate fingerprint,
  with renewal before expiry, one shared in-flight renewal, and clearing when the
  deployed certificate changes.
- Managed bootstrap: `initSecrets` accepts an optional config and, in managed
  mode, reads the configuration-only snapshot from `POST /api/v1/auth/bootstrap`.
- `ManagedIdentityOptions` and `ManagedBootstrapSnapshot` types from the Node
  bootstrap entry.

### Changed

- In managed mode, a 401 from the controller clears the rejected bearer and
  replays the request once when the method can be replayed (GET, HEAD, OPTIONS,
  PUT, DELETE) and its body can be sent again; POST and PATCH are not replayed.
- In managed mode, the legacy client-token endpoints and helpers
  (`getClientToken`, `generateClientToken`, `/api/v1/auth/token`,
  `/api/v1/auth/validate-client-token`) refuse instead of falling back, and
  authenticated requests do not follow redirects.
- Legacy mode is unchanged: without `managedIdentity`, requests, bootstrap and
  the client-token flow behave as in 5.2.2.

### Technical

- Shared OAuth contract fixture with the Python SDK under
  `tests/fixtures/managed-identity/`, and a local managed-identity E2E runner
  (`pnpm run test:e2e:managed`). The GitHub Actions E2E job is still open.
- Tests for refusals, constructor validation, certificate and key mismatch,
  unreadable CA path, and the single 401 replay.

## [5.2.2] - 2026-11-14

### Fixed

- `handleRouteError` and `asyncHandler` keep an `AppError`'s `errorType` as the
  RFC 7807 `type` in the response body. Before, `createErrorResponse` built
  `type` from the status code alone, so only `AppError.toErrorResponse()`
  honoured `errorType`. `AppError`s without `errorType`, `AppError`s given a
  validation-errors array, and plain `Error`s answer exactly as before; title
  and status are unchanged.

### Technical

- Add a wire test that drives a real HTTP server through `asyncHandler` and
  `handleRouteError` and checks the body callers receive.

## [5.2.1] - 2026-11-12

### Fixed

- Automatic HTTP diagnostics omit request and response bodies for security API
  routes, including debug and failure records, while retaining safe status,
  timing and correlation metadata. Security-route log errors use a fixed message
  so response-only plaintext cannot be echoed.
- Default log masking covers `plaintext`, exact normalized `value` and
  `encryptionKey` in packaged and fallback configurations. Benign composite
  names such as `totalValue` remain visible unless explicitly configured or
  matched by another sensitive token.

### Technical

- Centralize security-route diagnostic handling and expand unit, E2E and live
  harness coverage for safe request, response and failure logging.

## [5.2.0] - 2026-11-10

### Changed

- **Node runtime support** - The published SDK now requires Node.js 24 or newer.
  Node.js 22 is no longer supported.

### Technical

- Run required SDK, packed-consumer, bootstrap, HTTP and server/browser demo
  validation on Node.js 24, remove the Node.js 22 compatibility lane and delete
  the optional Node.js 26 readiness job.
- Cancel superseded pull-request validation while keeping `main` and manual runs
  independent, and align the repository with the canonical platform policy.
- Allow freshly published internal `@aifabrix/*` packages through the existing
  dependency release-age policy while preserving its controls for external
  packages.

### Migration

- Upgrade the application runtime to Node.js 24 before adopting version 5.2.0.
  Node.js 22 consumers must remain on an earlier SDK version until their runtime
  is upgraded.
- This minor release is an explicitly approved version-policy exception and is
  not runtime-backward-compatible for Node.js 22 users.

## [5.1.0] - 2026-10-23

### Changed

- **Node runtime support** - The published SDK support floor moves from the
  previously documented Node.js 18+ contract to Node.js 22+, while repository
  development and the private demo applications use Node.js 24.

### Technical

- Pin pnpm 12.11.2, adopt the canonical platform baseline and controlled install
  policies, and add required Node.js 22/24 plus non-blocking Node.js 26 CI coverage.
- Add independent packed-package consumers for CommonJS/ESM exports, Node-only
  bootstrap isolation, and Express 4/5 declarations, while retaining server,
  frontend, browser-bundle, HTTP and bootstrap validation.
- Update the publication workflow to Node.js 24, exact pnpm, packed-consumer proof
  and npm provenance, and add grouped dependency update configuration.

### Migration

- Consumers on Node.js 18 or 20 must upgrade to a supported Node.js 22 or newer
  runtime before adopting the next published package containing this change.

## [5.0.6] - 2026-10-15

### Technical

- Formatting-only cleanups in `applications.api.ts`, `auth-cache-helpers.ts` and `application-url-resolver.ts` (no behavior change), plus the server `index.html` and client-token endpoint test.
- `.gitignore` ignores machine-local agent settings (`.claude/settings.local.json`, `.codex/config.toml`).

## [5.0.5] - 2026-10-15

### Fixed

- Automatic HTTP audit and debug logs no longer send `application: "***MASKED***"`; the field is omitted so the logger resolves the application from the client token or the app part of a standard `miso-controller-{env}-{app}` clientId, and Audit & Logs shows real application names again.
- Logs never use the raw `clientId` as the `application` label; when neither the client token nor the clientId format yields an application, the label is left out of the request and the controller attributes the log to the authenticated application. The `clientId` option of `getWithContext`/`getLogWithRequest` is deprecated and ignored.

## [5.0.4] - 2026-10-15

### Fixed

- DataClient preserves HTTP 403 authorization failures without clearing the valid browser session or redirecting to login.

## [5.0.3] - 2026-09-30

### Fixed

- Explicit auth strategies now try the next available method after ordinary HTTP 401s, with fresh application tokens and no stale authorization headers. Typed bootstrap failures, non-auth errors, cancellation and consumed bodies are never replayed.
- `client-credentials` strategy uses the existing token owner; normal endpoints never receive client ID/secret.
- Controller errors and automatic HTTP/encryption diagnostics redact known credentials and encryption values, preserve safe diagnostic fields and correlation, and use transport-authoritative status.

### Added

- Real-HTTP SDK E2E tests with isolated grant/bootstrap/controller fixtures, plus a dedicated-app live encryption harness for local/managed round trips, invalid-key diagnostics and recovery.

## [5.0.2] - 2026-09-27

### Changed

- **Origin-routed transports** - `InternalHttpClient` classifies every request by target origin. Relative paths and URLs on `controllerUrl` / `controllerPrivateUrl` / `controllerPublicUrl` carry `x-client-token` and, under a managed runtime, the origin pin and bootstrap response handling. Every other absolute URL (LLM providers, CRMs, webhooks) is sent on a credential-free transport inside the same client: no token lookup, no `x-client-token`, SDK credential headers copied in by the caller are removed, and a provider 401 neither clears the client token nor invalidates the runtime. Protocol-relative URLs and `baseURL` overrides to another origin are external. Replaces both the pre-5.0 behaviour (token sent to every host) and the 5.0 behaviour (`untrusted-request-target` for every non-controller host). Mirrors miso-client python.

### Added

- `RequestTarget` / `originOf` (`src/utils/request-target.ts`) and `InternalHttpClient.getExternalAxiosInstance()`.

## [5.0.1] - 2026-09-27

### Fixed

- **Internal controller bootstrap** - Allow HTTP controller URLs for local and private hosts during client-credential bootstrap while continuing to require HTTPS for public hosts.

## [5.0.0] - 2026-09-26

### Changed

- **Application bootstrap** - Use Miso client ID and secret to obtain an initial client token, then fetch and renew snapshots with client tokens in `client-credentials` mode. Local configuration remains compatible.
- **Provider removal** - Removed the external identity adapter, dependency, provider options and settings. Deployments must update their mode and initial credentials together with the SDK.
- **Contract validation** - Export `validateSnapshot` and `BootstrapSnapshot` from the Node-only bootstrap entrypoint. Preserve terminal denial, explicit restart recovery and secret-free diagnostics.
- **Clean packages** - Clear build output before compilation so deleted modules cannot remain in published artifacts.

### Migration

- Call `initSecrets()` without provider options. For remote startup set
  `MISO_AUTH_MODE=client-credentials`, `MISO_CLIENTID`, `MISO_CLIENTSECRET` and
  the HTTPS `MISO_CONTROLLER_URL`. Remove the previous identity provider dependency
  and settings. Local/unset mode remains supported. See [application bootstrap](docs/application-bootstrap.md).
- Development validation passed on dev01; production rollout still requires
  controller contract/revocation and consumer connection-rebuild certification.

## [4.24.1] - 2026-09-24

### Fixed

- **Browser-session single-flight ordering** - Join an active in-process recovery
  before applying rate-limit or failure-backoff suppression, so concurrent
  unauthorized/manual waiters receive the owner's result instead of returning an
  avoidable suppressed `401`.

### Technical

- **Backoff concurrency regression coverage** - Added successful and failed periodic
  owner cases proving that waiters coalesce without extra recovery callbacks while
  disposal and independent backoff behavior remain unchanged.

## [4.24.0] - 2026-09-24

### Changed

- **Breaking browser-session lifecycle** - Replaced the six legacy DataClient
  recovery fields with one typed `browserSession` configuration and one per-client
  coordinator for four-minute periodic, overdue visibility/online, manual, and `401`
  recovery.
- **Bounded request replay** - Only `GET`/`HEAD` replay once after real recovery;
  mutations and `403` never replay, replayed `401` is final, and failure/429
  suppression is per DataClient.
- **Async terminal disposal** - `dispose(): Promise<void>` synchronously stops new
  recovery, removes lifecycle listeners/timers, drains the current callback, and
  prevents late fallback, token persistence, or replay.

### Removed

- **Legacy recovery owners** - Removed activity-triggered auth HTTP, the separate
  orchestration/WeakMap single-flight modules, direct recovery helpers, deprecated
  config aliases, and browser-storage/cross-tab coordination expectations.

### Security

- **Cookie and token boundary** - Cookie recovery persists no token or sentinel and
  injects no SDK-managed user bearer; bearer recovery persists only the real callback
  result. No browser coordination state or credential telemetry is created.

### Technical

- **Deterministic lifecycle coverage** - Added fake-clock scheduler, single-flight,
  replay/backoff, disposal-drain, storage-unavailable, and negative type-contract
  regressions for the replacement API.
- **Server validation compatibility** - Kept the server test project on its supported
  TypeScript deprecation baseline and isolated client-token endpoint tests from
  runtime application-status origin resolution.

### Migration

- **Miso 244.0** - Replace the six legacy DataClient fields with
  `browserSession: { restore, refresh, clearCachedAuthState,
  periodicRefreshIntervalMs: 240000 }`; remove the AppShell/Tenant Activation direct
  restore timers and route raw protected-request recovery through
  `recoverBrowserSession("unauthorized")`.
- **Dataplane 590.0** - Use the same `browserSession` object, remove activity/hold
  user-session network recovery, retain passive idle/hold and distinct client-token
  ownership, and await `dispose()` before the existing controller logout or client
  replacement.
- **Rollback** - Pin `@aifabrix/miso-client@4.23.1` exactly and restore the matching
  consumer integration commit and lockfile. Version `4.24.0` has no compatibility
  mode for the removed recovery configuration.

## [4.23.1] - 2026-09-19

### Fixed

- **Runtime revocation** - Invalidate runtime tokens and secrets on typed controller identity-denial responses, while preserving local mode and ordinary user/RBAC denial behavior.
- **Expired bootstrap tokens** - Prevent rejected-token reuse, coalesce bounded refresh, ignore late expiry for replaced tokens, and return failed operations without automatic replay.
- **Managed request isolation** - Pin normal managed-runtime requests to the startup controller HTTPS origin, disable redirects, and reject foreign targets, URL credentials and Basic authentication overrides before dispatch.

### Technical

- **Regression coverage** - Added protected-response, request-origin, configuration size and clock-skew boundary tests; local/older-controller package smoke remains green.
- **Remote rollout** - Controller-owned shared-fixture parity and live platform/consumer certification remain required before production rollout. No live platform is currently installed for certification.

## [4.23.0] - 2026-09-19

### Added

- **Server secrets initialization** - Added the Node-only `@aifabrix/miso-client/bootstrap` entrypoint with `initSecrets()`, a shared runtime client, secret accessors, lifecycle notifications and awaitable cleanup.
- **Older-controller compatibility** - Unset/local mode reuses existing credentials and dotenv precedence without calling the bootstrap endpoint.
- **Legacy external provider** - Added an optional external identity adapter (removed in the unreleased migration), identity-only broker requests, strict v1 response validation, token-only SDK configuration and in-memory refresh. The legacy provider mode requires the new controller contract; protected-API denial integration, canonical parity fixtures and live certification remain incomplete and are required before production rollout.

### Security

- **Bootstrap isolation** - Pin the validated controller URL, isolate bootstrap HTTP interceptors, reject redirects, bound identity/HTTP operations, sanitize errors and prevent local-credential fallback after legacy-provider failure.
- **Runtime lifecycle** - Guard outbound requests after invalidation or close, enforce independent token/secret deadlines, suppress late refresh results and make shutdown idempotent.

### Technical

- **Validation** - Added unit and fresh-process package checks for local compatibility, browser exclusion, remote startup, expiry, cancellation and redaction. Publishing CI runs the package smoke check after building.
- **Release process** - Stage version-line release branches for human PR review before main promotion and npm publication.

## [4.22.4] - 2026-09-13

### Fixed

- **Client token fetch in Jest** - Load Node `http`/`https` agents with `require` and import axios statically so environment-token and InternalHttpClient token bootstrap no longer use ESM `import()` (which fails in the Jest VM without `--experimental-vm-modules`).

### Changed

- **TypeScript 6 / nodenext** - Updated compiler, ESLint, and lockfile module resolution for TypeScript 6.0.3.

## [4.22.3] - 2026-09-13

### Fixed

- **Cross-application private CORS bootstrap** - Preserve position-matched concrete bootstrap origins for both own-app and cross-app private/internal logical markers without querying private URL state from Controller.

## [4.22.2] - 2026-09-13

### Fixed

- **CORS bootstrap/private parity** - Resolve current public CORS markers from Controller while retaining position-matched concrete private/internal bootstrap origins from application configuration; targeted internal references and unresolved private bootstrap values remain fail-closed.

## [4.22.1] - 2026-09-13

### Fixed

- **Application-status response contract** - Unwrap the Controller's `{ data: application }` response before runtime public URL and CORS resolution, while retaining compatibility with legacy unwrapped responses.

## [4.22.0] - 2026-09-13

### Added

- **Controller-owned runtime URLs** - Added current public `url://` resolution through the existing application-status API, including full URL, host, virtual-directory, and declared cross-application references.
- **Dynamic CORS origins** - Added asynchronous logical-origin resolution before the existing synchronous origin matcher so Front Door and custom-domain changes take effect without restarting applications.

### Security

- **Fail-closed URL lookup** - Internal/private references, malformed canonical URLs, credential-bearing URLs, unavailable targets, and unauthorized cross-application reads are rejected.
- **No client URL cache** - Public URL and CORS resolution always reads current Controller status rather than retaining an independently stale client cache.

## [4.21.0] - 2026-08-27

### Added

- **Remembered filter store** - Added the browser-safe `@aifabrix/miso-client/filter-store` entry point with a generic vanilla Zustand store for persisting page-specific filter queries across visits.
- **Filter persistence controls** - Added scoped storage keys, shared query actions, reset, schema version migration, custom storage, and manual hydration support for Dataplane and Miso UI consumers.

### Security

- **Filter storage isolation** - Persisted queries are isolated by application, user, and page scope; browser storage failures fall back safely without persisting tokens or client credentials.
- **CodeQL remediation** - Hardened credentialed CORS origin matching, made console formatting safe for untrusted values, and replaced demo server throttling with maintained Express rate limiting.
- **Manual security gate** - Updated the manual CodeQL workflow to coexist with GitHub Default Setup, fail on findings, and retain SARIF artifacts for review.

## [4.20.0] - 2026-07-27

### Added

- **Datetime formatting SDK utilities** - Added shared datetime formatting utilities and public datetime typing for consistent locale-aware and timezone-aware formatting across SDK consumers.
- **Datetime formatting developer documentation** - Added dedicated datetime formatting guidance and usage examples in SDK docs.

### Changed

- **SDK export surface for datetime helpers** - Updated SDK exports to expose datetime formatting primitives through the public package entry for direct consumer usage.
- **Security and quality hardening sweep** - Applied broad security and quality remediation updates across auth/logging, request handling, stubs, and validation-related SDK/server support code.

### Technical

- **Datetime and remediation regression coverage** - Expanded and updated unit/integration test coverage to lock datetime behavior and remediation changes.
- **Release workflow command alignment** - Added strict `/push-github` release orchestration command to enforce release-branch to `main` merge approval and publish workflow consistency.

## [4.19.0] - 2026-06-23

### Added

- **Session recovery orchestration utilities** - Added reusable orchestration modules `session-recovery-orchestration` and `data-client-auth-recovery` for trigger normalization, cooldown/dedupe guards, and request-path single-flight auth recovery.
- **Parity-focused test coverage** - Added `session-recovery-orchestration` and `data-client-activity-refresh` unit suites to validate telemetry reasons and browser trigger behavior.

### Changed

- **Session orchestration parity core (plan 62)** - DataClient browser session orchestration now uses shared helper-first guards for immediate-first activity handling, non-manual cooldown (`<=1/60s`), post-recovery dedupe, and inflight suppression across activity-driven recovery paths.
- **Activity trigger coverage parity** - Browser activity recovery wiring now includes `visibilitychange` and `online` triggers in addition to `mousemove` / `click` / `keydown`, while preserving existing config keys (`enableActivitySessionRefresh`, `activitySessionRefreshIntervalMs`, `onSessionRestore`, `onTokenRefresh`).
- **401 recovery single-flight** - Concurrent request-driven `401` recovery attempts now share one auth-recovery flight per client config before retrying requests, preventing duplicated restore/refresh storms.
- **Legacy listener cleanup** - Removed deprecated compatibility activity-listener wrapper and retained the parity entrypoint only.

### Fixed

- **Bounded auth error handling** - Preserved deterministic no-recovery behavior for `403/422` paths while keeping bounded `401` retry behavior aligned with session recovery rules.

### Technical

- **Release preparation and plan finalization** - Synchronized Plan 62 implementation evidence, migration guidance artifacts, and release metadata for consumer handoff.

## [4.18.0] - 2026-06-19

### Changed

- **DataClient explicit activity policy contract** - Added `enableActivitySessionRefresh` and `activitySessionRefreshIntervalMs` to `DataClientConfig` and enforced fail-fast validation when browser session callbacks are configured without both explicit values.
- **Activity listener wiring control** - Browser activity-driven listener registration is now gated by `enableActivitySessionRefresh`; request-driven `401` restore/refresh flow remains active when listener wiring is disabled.

### Technical

- **Auto-init config alignment** - `autoInitializeDataClient` now builds `DataClient` with explicit activity-policy values to satisfy the runtime contract.
- **Regression coverage** - Added/updated unit and integration assertions for fail-fast policy enforcement, disabled-listener behavior, and preserved request-driven refresh recovery.

## [4.17.3] - 2026-06-11

### Changed

- **Browser user-token hard-stop (59.3)** - Removed active browser runtime dependency on persisted `miso_token` / `miso_token_expires_at`; browser user access-token continuity now stays runtime-memory-only with cookie-first restore/refresh callbacks.
- **OAuth callback handling semantics** - OAuth callback extraction remains strict (`token` / `access_token` only) and now returns token material for runtime-session continuity without JS-readable storage writes.

### Technical

- **Runtime hard-stop regression alignment** - Updated DataClient auth/session/logout and activity-refresh tests to enforce runtime-memory-only browser user-token behavior and preserve 59.1/59.2 boundary guardrails.

## [4.17.2] - 2026-06-11

### Changed

- **Browser client-token hard-stop (59.2)** - Removed browser persistence paths for `miso:client-token` / `miso:client-token-expires-at`; DataClient now keeps controller client-token material runtime-memory-only in browser flows.
- **Application context token sourcing** - `ApplicationContextService` now resolves client token context from runtime/config sources only, without browser `localStorage` fallback.

### Technical

- **Regression alignment for runtime-memory contract** - Updated DataClient and URL-join integration tests to enforce no browser `localStorage` dependency for client-token retrieval and refresh behavior.

## [4.17.1] - 2026-06-10

### Fixed

- **Strict browser-session hard-cut parsing** - Removed compatibility fallback behavior in strict browser/session flows: session payload parsing now requires the canonical `data` envelope, and token extraction now requires canonical `accessToken` (no `token`/`authToken` alias fallback).
- **Strict refresh callback writeback behavior** - `UserTokenRefreshManager.refreshIfDue()` no longer writes callback `refreshToken` values into runtime storage in strict hard-cut flow, preventing compatibility-style refresh-token persistence reintroduction.

### Technical

- **No-fallback regression coverage** - Added targeted unit assertions for strict no-fallback behavior in browser session parsing and refresh-manager callback handling.
- **Hard-cut revalidation** - Re-ran silent validation gates (`tests:typecheck`, `lint:fix`, `lint`, `test`) and synchronized plan validation artifacts for strict no-fallback closure.

## [4.17.0] - 2026-06-10

### Changed

- **Browser-session refresh request shape** - `createBrowserSessionClient().refresh()` now sends cookie-auth `POST /api/v1/auth/refresh` requests without a JSON body, matching cookie-first hard-cut semantics.
- **Browser-session token surface** - `SessionRestoreSuccess` no longer exposes `refreshToken` for browser flow helpers; browser callbacks continue to return access-token metadata only.
- **Browser auth documentation alignment** - Authentication/DataClient docs now explicitly describe callback result shape and cookie-first refresh semantics without browser refresh-token exposure.

### Technical

- **Tests/docs alignment** - Added regression coverage for no-body browser refresh requests and updated browser-auth documentation examples to reflect the current callback and refresh signatures.

## [4.16.0] - 2026-06-03

### Added

- **UI auth consolidation helpers** - `AUTH_CONTROLLER_PATHS`, `resolveBrowserApiBaseUrl`, `alignLoopbackHostnameWithPage`, `recoverBrowserSessionWithStaleCleanup` / `recoverBrowserSessionToUserToken` / `recoverBrowserSessionOrThrow`, `isUnauthorizedApiError`, `isInactiveTokenMessage`, `isStaleBrowserSessionFailure`, and client-token URL helpers (`extractClientTokenFromUrl`, `removeClientTokenFromUrl`) for shared miso-ui and dataplane app-ui browser auth.

### Changed

- **`sdk-exports` surface** - Removed `DataClient` and `dataClient` re-exports from the SDK exports entry; import them from the main package entry (`@aifabrix/miso-client`) instead.

### Technical

- Unit tests for browser session, recovery, URL resolution, loopback alignment, auth error helpers, and client-token URL utilities.
- Documentation: browser UI auth helpers in `docs/authentication.md`, enterprise cookie session flow in `docs/dataclient.md`, split-port troubleshooting in `docs/troubleshooting.md`.

## [4.15.5] - 2026-06-03

### Added

- **Browser session utilities** - `createBrowserSessionClient`, `createCookieSessionCallbacks`, and `ensureBrowserAccessToken` for cookie-first controller auth (`GET /api/v1/auth/session`, `POST /api/v1/auth/refresh`) with retries, deduplication, and `SessionRestoreResult` typing shared across dataplane and miso-ui.

## [4.15.4] - 2026-06-03

### Changed

- **Browser localhost preservation in URL resolver** - `resolveControllerUrl` and `resolveKeycloakUrl` now replace `localhost` with `127.0.0.1` only in server environments, preserving `localhost` in browser contexts so cookies, OAuth redirects, and API calls stay aligned with the host the user used to sign in.

### Technical

- **Tests** - Added unit coverage asserting browser environments retain `localhost` while server environments still normalize to `127.0.0.1`.

## [4.15.1] - 2026-05-29

### Changed

- **Cookie-first browser refresh payload handling** - Browser refresh through `/api/v1/auth/refresh` now consistently ignores optional `refreshToken` input and sends no JSON body for the request.
- **Browser session token persistence semantics** - Browser auth utilities and activity-driven refresh flow now persist only access-token session state for cookie-first behavior, while keeping device refresh contract separation unchanged.
- **Contract clarity for browser session settings** - DataClient token-key defaults and auth-service refresh documentation were aligned with final `miso_token`-first contract semantics.

### Fixed

- **Refresh response normalization in service layer** - Auth service refresh mapping now normalizes `expiresIn` with a stable numeric fallback to prevent type inconsistencies in partial response shapes.

### Technical

- **Regression and contract tests** - Updated unit tests to enforce no-body browser refresh calls, no browser localStorage refresh-token persistence, and normalized refresh service mapping behavior.

## [4.15.0] - 2026-05-29

### Changed

- **Cookie-first browser refresh contract** - `/api/v1/auth/refresh` now supports browser cookie-first refresh calls without requiring a frontend `refreshToken` JSON payload, while preserving device refresh behavior on `/api/v1/auth/login/device/refresh`.
- **DataClient runtime-memory-first browser auth lifecycle** - Browser access token reads now prefer runtime memory state with deterministic stale-auth cleanup, while maintaining canonical `miso_token` persistence compatibility.
- **Activity-driven refresh listener** - Added browser user-activity-driven refresh checks (`mousemove`, `click`, `keydown`) with a 60-second cadence and no background polling loop.

### Technical

- **Tests** - Added/updated unit coverage for optional `/auth/refresh` request body behavior, activity-driven listener cadence, and listener cleanup on browser unload.
- **Boundary guard tests** - Added explicit non-regression assertions for browser/device refresh separation: browser refresh endpoint stays `/api/v1/auth/refresh`, device refresh endpoint stays `/api/v1/auth/login/device/refresh` with request-body `refreshToken`.

## [4.14.0] - 2026-05-19

### Changed

- **Final browser token contract (hard cutover)** - DataClient browser auth now uses canonical `miso_token` handling in the default path. Legacy migration keys (`token`, `accessToken`, `authToken`) and compatibility alias behavior are unsupported in final cutover semantics.
- **OAuth callback token alias policy** - OAuth hash callback supports `token` and `access_token`; legacy `accessToken` alias is removed from final cutover flow.
- **DataClient defaults** - Default `tokenKeys` now resolve to canonical final behavior (`miso_token`).

### Removed

- **Legacy/helper token compatibility API exports** - Compatibility-oriented token storage helper exports were removed from SDK public exports (`src/sdk-exports.ts`) as part of hard cutover cleanup.

### Technical

- **Auth recovery regression tests** - Added focused request-layer unit tests for restore-first `401` recovery ordering, refresh fallback behavior, and strict no-refresh behavior on `403`.

## [4.13.2] - 2026-05-14

### Fixed

- **`autoInitializeDataClient` with empty server `baseUrl`** - When the client-token payload returns an empty or whitespace-only `DataClientConfigResponse.baseUrl`, the SDK now merges the resolved init `baseUrl` (caller option or browser `window.location.origin`) before building `DataClient`, so `normalizeRootUrl` is not invoked with an empty root and initialization no longer fails for that response shape.

### Technical

- **Tests** - `tests/unit/data-client-auto-init.test.ts` asserts fallback behavior when the server config omits a usable `baseUrl`.

## [4.13.1] - 2026-05-14

### Added

- **`joinApiRoot(root, path)` and `normalizeRootUrl(root)` URL helpers** - Single, exported helper for joining a full base URL with a relative API path. Same code for every mount: `/`, `/miso`, `/data`, `/myapp`, or any custom virtual directory. `normalizeRootUrl` validates http/https and trims trailing slashes; `joinApiRoot` enforces leading-`/` paths and rejects absolute URLs as the path argument. Both are exported from `@aifabrix/miso-client` (see `src/sdk-exports.ts`).
- **`mergeRootUrlWithBasePath(root, basePath?)`** - Optional compatibility merge for an origin-only root plus a virtual-directory path; avoids applying the same path twice when the root already contains it. Exported from `@aifabrix/miso-client` with `joinApiRoot` and `normalizeRootUrl`.
- **Optional `controllerBasePath` on `MisoClientConfig`** - Applied when resolving the controller URL (browser/server) so split config (`https://domain.com` + `/miso`) matches full-URL behavior without double-prefix.
- **Optional `basePath` on `DataClientConfig`** - Merged once in `createDefaultConfig` into `baseUrl` with the same rules as `controllerBasePath`.
- **`coerceControllerUrlToAbsolute(raw, isBrowser)`** - Browser: path-only controller roots (e.g. `"/miso"`) resolve against `window.location.origin`. Server: `raw` must be a full `http(s)` URL. Exported from `@aifabrix/miso-client`; used by `resolveControllerUrl` and `getControllerUrl`.

### Changed

- **All backend HTTP URL building goes through `joinApiRoot`** - DataClient request URLs (`data-client-core.ts`), browser environment-token fetch (`data-client-auth.ts`), auto-init config fetch (`data-client-auto-init.ts`), and login/logout redirects (`data-client-redirect.ts`) now build URLs with `joinApiRoot`. `internal-http-client.ts` and `client-token-manager.ts` normalize the axios `baseURL` via `normalizeRootUrl`. There is now exactly one URL-join code path for the SDK.
- **`resolveControllerUrl` / `getControllerUrl`** - Apply `coerceControllerUrlToAbsolute` for browser path-only roots, then `mergeRootUrlWithBasePath` with `controllerBasePath`, then localhost normalization in the resolver.
- **Full-URL convention for `controllerUrl` / `controllerPublicUrl` / `controllerPrivateUrl` and `DataClientConfigResponse.baseUrl`** - These fields are documented as full URLs that may include a virtual-directory path (e.g. `https://domain.com/miso`). The **server** `DataClientConfigResponse` payload still has no `basePath` field; optional split-URL fields apply to **client** `MisoClientConfig` / `DataClientConfig` only.
- **Controller RBAC HTTP response validation** - `http-response-validator.ts` adds explicit shape checks for roles and permissions payloads and consolidates bypass handling (used by `InternalHttpClient`).

### Fixed

- **Environment-token fetch timeout** - `fetchTokenWithTimeout` in `client-token-endpoint.ts` clears the timer when the underlying request completes or fails, so a resolved token fetch cannot leave a pending timeout firing later.

### Docs

- **URL strategy guidance** - `docs/configuration.md` covers same-origin path-only `controllerPublicUrl`, optional `controllerBasePath`, exported helpers, and server vs client config. `docs/dataclient.md` documents optional `basePath`. `docs/troubleshooting.md` and `docs/README.md` updated as before.

### Technical

- **Tests** - `tests/unit/url-join.test.ts` and `tests/unit/controller-url-resolver.test.ts` cover URL helpers and path-only browser resolution; `tests/unit/url-join-integration.test.ts` covers end-to-end `joinApiRoot` flows for multiple mounts; `tests/unit/utils/http-response-validator.test.ts` covers RBAC response validation.
- **Internal `MisoClient` imports** - Several SDK modules import `MisoClient` from `miso-client` for a clearer public entry boundary; unit tests updated to match.
- **Integration harness** - `test_integration.ts` surfaces encryption key mismatch errors with clearer context during manual integration runs.
- **Validation gates** - `pnpm run lint` (zero warnings), `pnpm run build`, `pnpm run tests:typecheck`, and `pnpm run test` all clean.

## [4.12.0] - 2026-05-05

### Added

- **Enterprise auth token lifecycle utilities** - Added compatibility-oriented helpers for access/refresh token key handling, expiration normalization, adaptive refresh scheduling, and a `UserTokenRefreshManager` utility.
- **Cookie-first browser auth recovery hooks** - Added DataClient config support for `onSessionRestore`, `preferCookieSessionRestore`, and `clearCachedBrowserAuthState` to enable enterprise SSO recovery flow before token refresh.

### Changed

- **DataClient default token key compatibility** - Default token keys now include `miso_token` alongside existing keys for migration-safe interoperability.
- **401 auth recovery behavior** - DataClient now attempts session restore first (when configured), then token refresh, then stale browser auth cleanup before redirect.

### Technical

- **Release preparation and validation** - Completed release validation gates with silent logs (`tests:typecheck`, `lint:fix`, `lint`, `test`) and aligned SDK release metadata for `4.12.0`.

## [4.10.0] - 2026-04-15

### Added

- **Data masking policy controls** - `sensitive-fields.config.json` supports `neverMaskFields` (normalized-name allowlist) and `substringMinLength` (clamped 1–64, default 4) so audit masking can avoid false positives on common keys such as datasource `key` or `success` while still matching longer sensitive tokens in compound names.
- **`maskSensitiveData` optional `configPath`** - Per-call override loads that JSON for one invocation without changing global `DataMasker` cache; if the path is missing or not a file, behavior falls back to the default config (`MISO_SENSITIVE_FIELDS_CONFIG` or packaged default).

### Changed

- **Hardcoded sensitive-name fallbacks** - Default set no longer treats bare `key` or `cc` as sensitive; prefers explicit security-oriented names. Packaged JSON uses a `fields` map (with `mergeWithHardcodedDefaults`) and entries such as `encryptionkey` / `encryptionKey` alongside authentication, PII, and security groups, aligned with the Python SDK.
- **`maskValue` middle run** - Masked middle segment length matches Python: at least 8 asterisks, or the full remaining length when longer.

### Technical

- **Parity with Python 4.10.0** - Sensitive-fields loader merges `fields` or legacy `categories`, optional `fieldPatterns`, and env/default resolution; `getFieldPatterns()` returns only explicit `fieldPatterns` from config (empty array when unset).
- **Release version alignment** - Set package version to `4.10.0` in `package.json`.

## [4.9.0] - 2026-03-23

### Changed

- **Logs input contract migration (breaking)** - Replaced `application` with `applicationId` for logs query inputs in jobs, stats, and export surfaces.
- **Type contract alignment** - Updated `JobLogsQueryParams`, `GetLogStatsQueryParams`, and `ExportLogsQueryParams` to use `applicationId`-only filtering.
- **Documentation alignment** - Updated logs/audit guide and Wave 4 status notes to reflect `applicationId`-only input filtering behavior.

### Fixed

- **Regression protection for pass-through filters** - Updated API unit tests to assert `applicationId` is passed through correctly for jobs/stats/export query paths.

### Technical

- **Release validation** - Re-ran full validation gates (`tests:typecheck`, `lint:fix`, `lint`, `test`) with final verification loop before version bump.

## [4.8.1] - 2026-03-13

### Changed

- **Wave 4 list filter contract completion** - Added `clientId` to `LogsListQueryParams` for general/audit logs filtering.
- **Regression test coverage** - Expanded logs list API unit tests to assert `clientId` pass-through for `listGeneralLogs` and `listAuditLogs`.
- **Migration documentation clarity** - Updated logs/audit migration notes with explicit `applicationId` vs `clientId` semantics and `clientId` examples in id-based filters.

### Technical

- **Release validation** - Re-ran release validation gates (`lint:fix`, `lint`, `test`) before patch bump.

## [4.8.0] - 2026-03-13

### Added

- **Logs/audit id-based contracts** - Added `sourceId`, `externalSystemId`, `recordId`, and `clientId` coverage across SDK log/audit types and logger payload surfaces.
- **Id-based list filtering** - Added `applicationId/sourceId/externalSystemId/recordId` filtering support for logs/audit list query contracts and wrapper pass-through.

### Changed

- **Logs/audit migration (breaking)** - Replaced legacy `*Key` fields with `*Id` fields in public logs/audit SDK contracts and logger context flows.
- **API wrapper alignment** - Synchronized logs list wrappers and shared query parameter interfaces to preserve id-based filters end-to-end.
- **Documentation** - Updated migration guidance in `docs/audit-and-logging.md` with before/after examples for `*Key -> *Id` and `application -> applicationId`.

### Fixed

- **Unhandled async cache-delete rejections** - Hardened auth cache helper fire-and-forget deletion paths with explicit rejection handling to avoid unhandled promise warnings in tests/runtime.
- **Service-layer resilience** - Improved auth service fallback/error paths and expanded regression coverage for error handling behavior.

### Technical

- **Validation and reliability** - Revalidated release quality gates (`lint:fix`, `lint`, `test`, `build`) and expanded unit coverage for logs API pass-through, logger id fields, and migration regressions.
- **Type-safety cleanup** - Updated encryption service tests to use stricter `unknown`-based mocking patterns.

## [4.7.2] - 2026-03-07

### Added

- **Encryption response caching** - Encrypt and decrypt responses are now cached when `CacheService` is available and `cache.encryptionCacheTTL` is set (default 300 seconds). Cache keys use SHA-256 hashes of input and parameter name for security; same plaintext/ciphertext + parameter yields cached result and reduces controller call volume. Set `encryptionCacheTTL: 0` to disable.

### Changed

- **EncryptionService** - Optional `CacheService` and `encryptionCacheTTL`; cache-first for encrypt/decrypt with fallback to controller on miss or cache unavailable. Controller or validation errors are not cached.
- **MisoClient** - Wires `EncryptionService` with shared `CacheService` and `config.cache?.encryptionCacheTTL ?? 300`.
- **Configuration** - New optional `cache.encryptionCacheTTL` (seconds) in config types.

### Technical

- **Documentation** - Performance and reducing controller calls: cache usage, TTLs (`encryptionCacheTTL`), audit log batching (`audit.batchSize` / `audit.batchInterval`), and key-rotation guidance in `docs/configuration.md`, `docs/redis.md`, and `docs/audit-and-logging.md`.

## [4.7.1] - 2026-03-06

### Changed

- **Controller client authentication (breaking)** - miso-controller APIs accept **only** `x-client-token` for client authentication. `x-client-id` and `x-client-secret` are **not supported** on controller API endpoints. Obtain the client token via:
  - Pre-provided token: `clientToken` and `clientTokenExpiresAt` in config (e.g. from app backend or env).
  - Callback: `onClientTokenRefresh` to supply tokens from your backend or a dedicated token service.
  - If using `clientTokenUri` with client credentials, it must point to a token issuer that accepts client id/secret (e.g. app backend), not necessarily the controller. If the controller's token endpoint does not accept client credentials, use `clientToken` or `onClientTokenRefresh` only.
- **Project rules and README** - Documented client-token-only policy and recommended token acquisition patterns in project rules and docs.

### Added

- **User token exchange** - New `exchangeUserToken(externalToken)` API to exchange an external user token for a Keycloak token. Uses client token only (`x-client-token`); no client id/secret sent to the controller. Exposed on `AuthTokenApi`, `AuthApi`, and `MisoClient`.
- **Exchange types** - `ExchangeTokenRequest` and `ExchangeTokenResponse` interfaces in auth types; endpoint constant for `POST /api/v1/auth/token/exchange`.

### Technical

- **Client token manager** - Comment added that when `clientTokenUri` points at the controller, the controller may not accept client id/secret; prefer `clientToken` or `onClientTokenRefresh`.

## [4.7.0] - 2026-03-04

### Added

- **Deterministic trace-field normalization utilities** - Added shared logger trace helpers and centralized log entry builder modules.
  - New `trace-field-utils.ts` for first-non-empty resolution.
  - New `log-entry-builder.ts` to consolidate log entry construction and enriched context serialization.
- **Production safety marker gate** - Added `check:forbidden-markers` script and scanner utility to prevent temporary debug/trace markers from shipping in production code paths.

### Changed

- **Logger serialization hardening** - Unified precedence and non-empty clobber protection for key trace fields across logger paths.
  - `applicationId`, `correlationId`, `requestId`, `userId`, `application`, and `environment` now follow centralized resolution behavior.
  - Empty or whitespace context values no longer overwrite resolved non-empty trace values.
- **Unified logger parity** - `UnifiedLoggerService` now forwards traceability context to underlying logger methods for consistent behavior with direct, chain, and request-bound logging flows.
- **Audit/logging documentation** - Added production-safety check guidance and marker-gate usage in `docs/audit-and-logging.md`.

### Fixed

- **Traceability regression coverage** - Added/expanded regression tests to verify serialized payload preservation of `applicationId` and path parity in audit/general/error flows.
- **Context merge edge cases** - Added explicit test coverage for null/empty clobber scenarios and nested context preservation in audit payloads.

### Technical

- **Validation hardening** - Revalidated formatting/lint/tests and marker gate in release preparation pipeline.
- **Plan and validation artifacts** - Updated implementation/validation plans for SDK-only scope and release readiness.

## [4.6.0] - 2026-02-27

### Added

- **End-to-end trace propagation for controller calls** - Internal SDK HTTP pipeline now propagates request trace headers from async logger context.
  - Automatically forwards `x-correlation-id` and `x-request-id` (when available) on controller-bound requests.
  - Preserves explicitly provided headers (no overwrite behavior).
- **ISO-aligned log-level policy module** - Added centralized log-level threshold evaluator in `log-level-policy.ts`.
  - Enforces threshold for `debug/info/warn/error`.
  - Keeps `audit` events always on for compliance traceability.

### Changed

- **Centralized error contract resilience** - SDK HTTP error adapter now supports both structured SDK errors (`statusCode`) and RFC 7807 (`status` + `detail`) shapes.
- **Audit event normalization** - Empty audit action/resource values are normalized to `unknown_action` / `unknown_resource` to preserve complete audit records.
- **Validation command guidance** - Updated Cursor validation command specs to apply `< 0.5s` runtime guidance per individual unit test (not full-suite runtime).
- **Audit/logging documentation** - Updated `docs/audit-and-logging.md` with trace propagation, level-threshold behavior, and RFC 7807 compatibility guidance.

### Fixed

- **Rate-limit error mapping** - Added explicit mapping for rate-limit messages (`Too Many Requests` / `rate limit`) to HTTP `429` in Express error handling.
- **Correlation fallback handling** - RFC 7807 error response builder now falls back to `x-request-id` / `request-id` when `x-correlation-id` is not present.
- **Test typecheck compatibility** - Fixed strict test typing in `internal-http-client` interceptor tests for `tests:typecheck` stability.

### Technical

- **Reliability test matrix expansion** - Added regression coverage for status codes `400/401/403/404/409/422/429/500/503`.
- **Timeout behavior verification** - Added explicit timeout-path tests for internal HTTP client request execution.
- **Validation hardening** - Re-ran and passed validation pipeline (`tests:typecheck`, `lint:fix`, `lint`, `test`) with final verification loop.

## [4.5.0] - 2026-02-19

### Added

- **First-class warning logs** - Added native `warn` support across SDK logging APIs.
  - `LoggerService.warn(message, context?, options?)`
  - `LoggerChain.warn(message)` for fluent logging parity
  - `LogLevel` shared contract (`LOG_LEVELS`) with `warn` included

### Changed

- **Unified logger behavior** - `UnifiedLogger.warn(...)` now forwards to `LoggerService.warn(...)` instead of remapping to `info`.
- **Transport and API typing alignment** - `warn` is now preserved through logger HTTP payload typing and log type contracts (`LogEntry`, batch entries).
- **Documentation** - Updated audit/logging guide with explicit `warn` usage and migration guidance from `info + originalLevel=warn`.

### Fixed

- **Warn level remapping regression** - Removed silent `warn -> info` downgrade in logging flow.
- **Warn payload preservation** - Ensured warn level is transmitted unchanged in HTTP logger payloads.

### Technical

- **Exhaustive level mapping guard** - Added explicit level mapping handling in logger internals to reduce future contract drift.
- **Test coverage expansion** - Added/updated unit tests for core warn behavior, unified warn forwarding, fluent warn chain usage, and warn level acceptance in getter-level type checks.

## [4.4.4] - 2026-02-17

### Fixed

- **Logging environment routing** - Preserved `context.environment` and `context.application` as top-level log fields to prevent misrouting to default environments.
- **Audit batch payloads** - Stopped stripping `environment` and `application` in HTTP batch submissions so audit logs retain routing fields.

### Technical

- **Logging field preservation tests** - Expanded logger/audit tests to assert all top-level fields remain intact across Redis, HTTP batch, and event emit paths.
- **Client-token endpoint test stability** - Switched express tests to fake timers to avoid timeout flakiness.

## [4.4.3] - 2026-02-16

### Changed

- **pnpm-only project commands** - Standardized command docs, Cursor command specs, and release/validation instructions to use `pnpm` consistently.
- **Server client-token endpoint tests** - Updated timeout expectation coverage and handler invocation path in server integration flow.
- **Type-safety cleanup** - Removed `no-explicit-any` suppressions and replaced with explicit typings across SDK/server stubs and tests.

### Fixed

- **Validation pipeline stability** - Resolved lint/test regressions introduced during large lint-compliance refactors (logging expectations, error-handler behavior, application-context fallbacks).
- **Server build compatibility** - Fixed `createClientTokenEndpoint` handler invocation in `server/src/server.ts` to match Express `RequestHandler` signature.

### Technical

- **Lint compliance refactor pass** - Reduced complexity/size hotspots across API, services, express helpers, and utils without changing ESLint configuration thresholds.
- **Logging policy hardening** - Removed indirect logging workarounds and aligned implementation with architecture-approved console logging + narrow suppressions.

## [4.4.2] - 2026-02-10

### Technical

- Release 4.4.2 – version bump and validation.

## [4.4.1] - 2026-02-09

### Added

- **Application status and URLs (server-side)** - New SDK methods for updating and fetching application status
  - `updateMyApplicationStatus(body, options?)` - Update current application's status, url, internalUrl, port via POST self/status
  - `getApplicationStatus(envKey, appKey, authStrategy?)` - Fetch any application's status and URLs (without configuration)
  - `getMyApplicationStatus(options?, authStrategy?)` - Fetch current application's status using context when envKey/appKey omitted
  - Uses `ApplicationContextService` for default envKey/appKey when omitted (client token / clientId parsing)
  - New types: `UpdateSelfStatusRequest`, `UpdateSelfStatusResponse`, `ApplicationStatusResponse`
  - Endpoints: `POST /api/v1/environments/:envKey/applications/self/status`, `GET /api/v1/environments/:envKey/applications/:appKey/status`
- **LoggerContextStorage** - Exported for background operation context (e.g. Keycloak sync, cron jobs)
  - Use `LoggerContextStorage.getInstance().runWithContextAsync(context, async () => { ... })` for operations without request middleware

### Changed

- **Encryption key configuration** - Renamed environment variable from `MISO_ENCRYPTION_KEY` to `ENCRYPTION_KEY` across types, services, config loader, and tests for consistency
- **README** - Updated API documentation links and usage instructions for the AI Fabrix Builder

## [4.4.0] - 2026-02-04

### Changed

- **Logging API Simplification (Breaking)** - Removed auto-computable request fields from the public logging surface
  - Deprecated setters for request/user context (`withToken`, `addUser`, `addCorrelation`, `addApplication`) and removed `getWithToken`
  - Introduced `withResponseMetrics(responseSize, durationMs)` to replace request-metric setters
  - Public logging now relies on request middleware/AsyncLocalStorage for request/user context

### Fixed

- **Timer cleanup** - Unref’d internal timeouts/intervals to avoid keeping the process alive during tests
- **Timeout handling** - Ensured request timeout promises are cleared on completion

### Technical

- **Tests** - Jest runs in-band with `--detectOpenHandles` for stability
- **Docs/Examples** - Updated logging documentation and examples to reflect the simplified API

## [4.3.1] - 2026-02-01

### Fixed

- **DataClient ApiRequestOptions** - Resolved type conflict between DataClient's `cache` option and `RequestInit.cache`
  - `ApiRequestOptions` now extends `Omit<RequestInit, "cache">` so the DataClient-specific cache options object does not conflict with the standard fetch cache type
- **InternalHttpClient post/put** - Prevented duplicate or conflicting request body when `config.data` was passed together with the body argument
  - `post()` and `put()` now omit `data` from the config object before calling axios so the body is only passed via the second argument

### Technical

- **TypeScript config** - Added `DOM` to `lib` for fetch/RequestInit types, `preserveSymlinks: true`; Jest types limited to test config via `tsconfig.test.json`

## [4.3.0] - 2026-01-27

### Added

- **Authentication Method Detection** - Enhanced 401 error responses with `authMethod` field to identify which authentication mechanism failed
  - New `AuthErrorMethod` type: `'bearer' | 'api-key' | 'client-token' | 'client-credentials' | null`
  - `MisoClientError.authMethod` property indicates which auth method caused the failure
  - `ErrorResponse.authMethod` field included in structured error responses
  - New `detectAuthMethodFromHeaders()` helper for client-side auth method detection when controller doesn't return it
  - Exported `AuthErrorMethod` type and `detectAuthMethodFromHeaders` helper from SDK
  - Unit tests for auth method detection and error handling

### Technical

- **Code Size Compliance** - Refactored `internal-http-client.ts` to comply with 500-line file limit
  - Extracted client token management into new `client-token-manager.ts` (226 lines)
  - Reduced `internal-http-client.ts` from 541 to 366 lines
  - New helper functions: `generateCorrelationId()`, `createHttpAgent()`, `extractTokenFromResponse()`, `formatTokenFetchError()`, `fetchClientToken()`, `refreshClientTokenFromCallback()`, `isTokenValid()`

## [4.2.0] - 2026-01-26

### Added

- **User Info Caching** - Added caching for `getUserInfo()` to reduce redundant controller API calls
  - Cache key format: `user:{userId}` with configurable TTL (default 300 seconds / 5 minutes)
  - Automatically extracts userId from JWT token for cache key generation
  - Falls back to controller when cache miss or Redis unavailable
  - New `clearUserCache(token)` method to invalidate cached user info
  - `logout()` now clears user cache in addition to token cache
  - New `userTTL` configuration option in `cache` settings

### Changed

- **RFC 7807 Compliance** - Improved error responses in `client-token-endpoint.ts`
  - All 11 error responses now use RFC 7807 Problem Details format
  - Added 504 Gateway Timeout to error type mappings
  - Error responses include `type`, `title`, `status`, `detail`, and `instance` fields

### Technical

- **Code Quality Refactoring** - Refactored 13 methods across 11 files to comply with 30-line method limit
  - `auth.service.ts`: Extracted `extractTokenFromEnvResponse()` helper
  - `internal-http-client.ts`: Extracted `createHttpAgent()`, `extractTokenFromResponse()`, `formatTokenFetchError()`
  - `client-token-endpoint.ts`: Extracted `extractHttpStatus()`, `isNetworkOrTimeoutError()`, `handleTokenError()`, `buildConfigResponse()`
  - `role.service.ts`: Extracted `buildAuthStrategy()`, `getEnvironmentParams()`, `resolveUserId()`, `fetchRolesFromController()`
  - `permission.service.ts`: Similar helper extraction pattern
  - `config-loader.ts`: Extracted `loadRedisConfig()`, `loadAuthStrategy()`, `loadKeycloakConfig()`, `loadAllowedOrigins()`
  - `errors.ts`: Extracted `transformErrorEnvelope()`, `transformDirectError()`
  - `error-handler.ts`: Added lookup tables `PRISMA_ERROR_MAP`, `MESSAGE_PATTERN_MAP`, extracted `logError()`
  - `error-types.ts`: Extracted `ERROR_TYPE_MAP`, `ERROR_TITLE_MAP` lookup tables
  - `data-client.ts`: Extracted `checkCircuitBreaker()`, `recordFailure()`, `executeRequest()`
  - `logger-context.middleware.ts`: Extracted `buildLoggerContext()`
- File size reduction in `auth.service.ts` from 515 to 500 lines via JSDoc consolidation

## [4.1.0] - 2026-01-21

### Changed

- **Encryption Key Parameter** - `encryptionKey` is now sent to the controller for server-side validation
  - Added `encryptionKey` field to `EncryptRequest` and `DecryptRequest` interfaces
  - `EncryptionService` validates encryption key is configured before API calls
  - Throws `ENCRYPTION_KEY_REQUIRED` error with helpful message if key is missing

### Added

- `ENCRYPTION_KEY_REQUIRED` error code in `EncryptionError` class
- Tests for encryption key validation in `EncryptionService`
- Tests for `MISO_ENCRYPTION_KEY` environment variable loading in `config-loader`

### Technical

- `EncryptionError.parameterName` is now optional (not applicable for `ENCRYPTION_KEY_REQUIRED` errors)
- `EncryptionService` constructor accepts optional `encryptionKey` parameter
- `MisoClient` passes `config.encryptionKey` to `EncryptionService`

## [4.0.0] - 2026-01-20

### Breaking Changes

- **Removed `EncryptionUtil` class** - Local encryption via `EncryptionUtil.encrypt()`/`decrypt()` is no longer supported. Use the new controller-based `client.encryption` service instead.
- **Encryption Key Required** - The `encryptionKey` config option is now required for encryption operations
  - Load from `MISO_ENCRYPTION_KEY` environment variable
  - Or provide `encryptionKey` in `MisoClientConfig`
  - Throws `ENCRYPTION_KEY_REQUIRED` error if not configured when using encrypt/decrypt

### Migration Guide

**Before (v3.x) - Local encryption:**

```typescript
import { EncryptionUtil } from '@aifabrix/miso-client';

EncryptionUtil.initialize(); // Required ENCRYPTION_KEY env var
const encrypted = EncryptionUtil.encrypt('my-secret');
const decrypted = EncryptionUtil.decrypt(encrypted);
```

**After (v4.0) - Controller-based encryption:**

```typescript
import { MisoClient, loadConfig } from '@aifabrix/miso-client';

// Option 1: Use environment variable (recommended)
// Set MISO_ENCRYPTION_KEY in your .env file
const client = new MisoClient(loadConfig());

// Option 2: Provide in config
const client = new MisoClient({
  controllerUrl: 'https://miso-controller.example.com',
  clientId: 'my-app',
  clientSecret: 'secret',
  encryptionKey: 'your-encryption-key', // Required for encryption operations
});

const result = await client.encryption.encrypt('my-secret', 'param-name');
// result.value: 'kv://param-name' (Key Vault) or 'enc://v1:...' (local)
// result.storage: 'keyvault' or 'local'

const decrypted = await client.encryption.decrypt(result.value, 'param-name');
```

### Why This Change?

- **Centralized key management** - Encryption keys are managed by the controller, validated server-side
- **Deployment secret storage** - Production environments can supply credentials through their deployment secret store
- **Application isolation** - Each application can only access its own encrypted parameters
- **Audit logging** - All encryption/decryption operations are logged by the controller
- **Security** - Encryption key prevents misuse of rotated or leaked application credentials

### Added

- `client.encryption.encrypt(plaintext, parameterName)` - Encrypt a value via controller
- `client.encryption.decrypt(value, parameterName)` - Decrypt a value via controller
- `EncryptionService` class - Service layer with parameter and encryption key validation
- `EncryptionError` class - Error class with codes: `ENCRYPTION_FAILED`, `DECRYPTION_FAILED`, `INVALID_PARAMETER_NAME`, `ACCESS_DENIED`, `PARAMETER_NOT_FOUND`, `ENCRYPTION_KEY_REQUIRED`
- `EncryptResult` type - Return type for encrypt operations
- `EncryptionApi` class - API layer for controller communication
- `encryptionKey` config option - For server-side encryption key validation
- `MISO_ENCRYPTION_KEY` environment variable support in `loadConfig()`

### Removed

- `EncryptionUtil` class - Use `client.encryption` instead

### Technical

- **New files**: `src/api/encryption.api.ts`, `src/api/types/encryption.types.ts`, `src/services/encryption.service.ts`, `src/utils/encryption-error.ts`
- **Deleted files**: `src/express/encryption.ts`
- **Tests**: `tests/unit/api/encryption.api.test.ts`, `tests/unit/services/encryption.service.test.ts`

## [3.9.0] - 2026-01-14

### Added

- **Enhanced Filter System** - Comprehensive filter parsing, validation, and SQL compilation
  - **Dual format parsing**: Support for both colon format (`status:eq:active`) and JSON format (`{"status":{"eq":"active"}}`)
  - **Schema-based validation**: Define filterable fields, allowed operators, and value types per resource
  - **Type coercion**: Automatic value validation and conversion for string, number, boolean, uuid, timestamp, and enum types
  - **SQL compilation**: Generate PostgreSQL-safe parameterized WHERE clauses with `compileFilter()`
  - **Human-readable errors**: RFC 7807 compliant structured error responses with error codes (UNKNOWN_FIELD, INVALID_OPERATOR, INVALID_TYPE, etc.)
  - New `ilike` operator for case-insensitive pattern matching
  - New types: `FilterSchema`, `FilterFieldDefinition`, `FilterError`, `CompiledFilter`
  - New utilities: `validateFilter()`, `coerceValue()`, `compileFilter()`, `createFilterSchema()`
  - Filter meta-schema for validating custom filter schemas (`src/schemas/filter.schema.json`)

### Changed

- **Code Size Compliance** - Refactored large files to comply with 500-line guideline
  - `data-client.ts`: 995 → 416 lines (extracted to helper modules)
  - `data-client-request.ts`: 683 → 280 lines
  - `data-client-auth.ts`: 654 → 290 lines
  - `internal-http-client.ts`: 741 → 496 lines
  - `auth.service.ts`: 825 → 462 lines
  - `index.ts`: 681 → 472 lines
  - `logger.service.ts`: 597 → 480 lines

- **Console Logging Audit** - Cleaned up debug logging
  - Removed 10 debug `console.log` statements from `token-utils.ts` that could expose sensitive token data
  - All remaining console calls are appropriate error/warning logs or guarded by debug checks

### Technical

- **New filter utilities**: `src/utils/filter-schema.utils.ts` (497 lines), `src/utils/filter-colon.utils.ts` (119 lines)
- **New filter types**: `src/types/filter-schema.types.ts` (148 lines)
- **New helper modules** for DataClient refactoring:
  - `data-client-init.ts` - Initialization logic
  - `data-client-permissions.ts` - Permission helpers
  - `data-client-roles.ts` - Role helpers
  - `data-client-response.ts` - Response processing
  - `data-client-oauth.ts` - OAuth callback handling
- **New HTTP helpers**: `http-error-handler.ts`, `http-response-validator.ts`
- **New auth helper**: `auth-error-handler.ts` - Centralized auth error formatting
- **New tests**: `filter-colon-format.test.ts` (178 lines), `filter-schema.utils.test.ts` (545 lines)
- **Documentation**: Updated `docs/reference-utilities.md` with filter system examples

## [3.8.2] - 2026-01-12

### Added

- **Keycloak Separate Private/Public URL Support** - Separate URLs for JWKS fetching and issuer validation
  - New `authServerPrivateUrl` configuration option for server-side JWKS fetching (internal network)
  - New `authServerPublicUrl` configuration option for browser-side and issuer validation (public network)
  - New `resolveKeycloakUrl()` utility function that automatically detects environment and selects appropriate URL
  - `validateTokenLocal()` now uses private URL for JWKS fetching on server, public URL for issuer validation
  - Environment variable support: `KEYCLOAK_SERVER_URL` (maps to `authServerPrivateUrl`), `KEYCLOAK_PUBLIC_SERVER_URL` (maps to `authServerPublicUrl`)
  - Maintains backward compatibility with existing `authServerUrl` configuration

### Technical

- **TokenValidationService** - Now uses `resolveKeycloakUrl()` for automatic URL resolution
  - JWKS URI construction uses resolved URL (private on server, public on browser)
  - Issuer validation always uses public URL (matches token's `iss` claim)
  - `determineTokenType()` updated to use public URL for issuer matching
- **controller-url-resolver.ts** - Added `resolveKeycloakUrl()` function (mirrors `resolveControllerUrl()` pattern)
- **config-loader.ts** - Added Keycloak environment variable support
- **Tests**: Comprehensive tests for `resolveKeycloakUrl()` and updated TokenValidationService tests

## [3.8.1] - 2026-01-10

### Changed

- **Unified Application Context Service** - Centralized application and environment extraction
  - New `ApplicationContextService` class to extract `application`, `applicationId`, and `environment` with consistent fallback logic
  - Extracts from client token first (if available), then falls back to parsing `miso-controller-{environment}-{application}` format from clientId
  - RoleService, PermissionService, LoggerService, and UnifiedLoggerService now use the unified service
  - Reduces code duplication and ensures consistent behavior across all services
  - Caches parsed results to avoid repeated extraction

### Fixed

- **Logger Context Application Fallback** - Fixed application fallback to use clientId when parsing fails
  - Logger getter methods (`getLogWithRequest`, `getWithContext`, `getWithToken`) now properly fall back to `clientId` when `application` cannot be extracted from client token or parsed from clientId format
  - Ensures application field is always populated in log entries, even when clientId format doesn't match expected pattern

### Technical

- **New service**: `src/services/application-context.service.ts` - Unified application context extraction (175 lines)
- **Test coverage**: Comprehensive tests in `tests/unit/application-context.service.test.ts` (323 lines, 100% coverage)
- **Code quality**: All services updated to use ApplicationContextService, reducing code duplication by ~50 lines

## [3.8.0] - 2026-01-10

### Added

- **Unified Logging Interface**: New minimal API with automatic context extraction
  - `getLogger()` factory function for automatic context detection from AsyncLocalStorage
  - `setLoggerContext()` and `clearLoggerContext()` for manual context management
  - `loggerContextMiddleware` Express middleware helper for automatic request context extraction
  - AsyncLocalStorage-based context propagation across async boundaries
  - Simplified API: `logger.info(message)`, `logger.error(message, error?)`, `logger.audit(action, resource, entityId?, oldValues?, newValues?)`
  - Automatic context extraction from AsyncLocalStorage (set by Express middleware or manually)
  - Works seamlessly in Express routes, service layers, and background jobs
  - Zero configuration required when middleware is used

### Documentation

- Added unified logging examples and guides (`docs/examples/unified-logging.md`)
- Updated Express middleware examples with unified logging pattern
- Added background job logging examples with unified interface
- Comprehensive API reference for UnifiedLogger interface in `docs/reference-services.md`

## [3.7.2] - 2026-01-10

### Added

- **Comprehensive Integration Tests** - Full end-to-end integration tests for Auth and Logs API endpoints
  - New `tests/integration/api-endpoints.integration.test.ts` with comprehensive endpoint coverage
  - Tests all Auth and Logs endpoints against real controller using credentials from `.env`
  - Validates endpoint paths, HTTP methods, request bodies, and response structures against OpenAPI specs
  - Tests error cases (invalid tokens, missing params, etc.) with proper status code verification
  - Gracefully skips tests if controller is unavailable (CI/CD friendly)
  - New npm script `test:integration:api` for running integration tests

### Changed

- **Logger Service Refactoring** - Improved code organization and maintainability
  - Moved logger service to modular structure in `src/services/logger/` directory
  - Split `LoggerService` into focused modules: `logger-chain.ts`, `logger-context.ts`, `logger.service.ts`
  - New barrel export `src/services/logger/index.ts` for cleaner imports
  - Maintains backward compatibility (no breaking changes to public API)

- **Error Handling Improvements** - Enhanced error handling across API layer
  - Updated error handling in integration tests to gracefully skip unavailable controllers
  - Improved error reporting and logging throughout API files
  - Enhanced user information retrieval functionality

- **Code Quality Improvements** - Refactoring for better readability and maintainability
  - Updated various components for improved logging and error reporting
  - Enhanced API response handling and validation
  - Improved code organization and structure

### Fixed

- **Linting Issues** - Fixed ESLint errors in internal HTTP client
  - Converted `require()` statements to use ESLint disable comments for Node.js-only code
  - Fixed `@typescript-eslint/no-var-requires` errors in `src/utils/internal-http-client.ts`

### Technical

- **New test infrastructure**:
  - Comprehensive integration test suite (`tests/integration/api-endpoints.integration.test.ts` - 554 lines)
  - New npm script: `test:integration:api` for running integration tests
  - Enhanced validation plans and summaries for API calls

- **Code organization**:
  - Logger service modularized into `src/services/logger/` directory structure
  - Improved separation of concerns with focused modules
  - Better code maintainability and testability

- **Documentation**:
  - Added endpoint validation summary documentation
  - Updated validation plans for API calls

## [3.7.1] - 2026-01-09

### Added

- **Enhanced Error Logging with Correlation IDs** - Comprehensive error logging system with structured error extraction
  - New `extractErrorInfo()` utility in `src/utils/error-extractor.ts` for structured error information extraction
  - New `logErrorWithContext()` utility in `src/utils/console-logger.ts` for enhanced console logging with correlation ID prefixes
  - Supports all error types: `MisoClientError`, `ApiError`, `AuthenticationError`, `NetworkError`, `TimeoutError`, and generic `Error`
  - Automatic correlation ID extraction from error responses or auto-generation when missing
  - Enhanced error context includes endpoint, method, status codes, response bodies, and stack traces
  - All API files updated with structured error logging (11 API files enhanced)
  - DataClient and Express error handlers updated with enhanced logging

- **Logger Service Getter Methods** - Public methods for external logger integration
  - New `getLogWithRequest()` method - Extracts IP, method, path, userAgent, correlationId, userId from Express Request
  - New `getWithContext()` method - Returns LogEntry with provided context and auto-generated correlation ID
  - New `getWithToken()` method - Extracts userId, sessionId, applicationId from JWT token
  - New `getForRequest()` method - Alias for `getLogWithRequest()` for consistency
  - All methods return complete `LogEntry` objects for integration with external logger tables
  - `generateCorrelationId()` method made public for consistent correlation ID generation

- **Unified JSON Filter Model** - Standardized JSON format for all filter representations
  - New filter operators: `isNull` and `isNotNull` for null/undefined checks
  - JSON format parser supports multiple input formats: direct object, JSON string, URL-encoded JSON, array of filters
  - Operator normalization (e.g., `equals` → `eq`, `>` → `gt`)
  - Comprehensive validation with clear error messages and examples
  - Filter conversion utilities: `filterQueryToJson()` and `jsonToFilterQuery()`
  - Query string builder outputs URL-encoded JSON format
  - Local filtering supports null checks with `isNull` and `isNotNull` operators

- **Server Code Improvements** - Enhanced Express server error handling and logging
  - Replaced all `console.log/error/warn` with MisoClient logger service
  - All route handlers wrapped with `asyncHandler()` wrapper for automatic error handling
  - Error middleware uses `handleRouteError()` from SDK for RFC 7807 compliance
  - Error logger configured with MisoClient logger via `setErrorLogger()`
  - All business logic errors use `AppError` for consistent error formatting
  - Automatic correlation ID extraction and error logging with full context

- **Frontend Code Improvements** - Enhanced React application error handling and code quality
  - Centralized error handling utilities (`src/utils/error-handler.ts`)
  - Centralized type definitions (`src/types/errors.ts`, `src/types/api.ts`)
  - Input validation utilities (`src/utils/validation.ts`) for role names, permission names, endpoints
  - Component refactoring: ApiTestingPage reduced from 589 to 79 lines (87% reduction)
  - New custom hooks: `useApiTesting` for API testing logic, `useLoadingState` for loading state management
  - Improved DataClientContext with retry logic and exponential backoff
  - Simplified ErrorDetailsDialog component (115 lines, reduced from 193)

- **Comprehensive Integration Tests** - Real integration tests for all auth and logs endpoints
  - New `tests/integration/api-endpoints.integration.test.ts` with comprehensive endpoint coverage
  - Tests all 24 auth endpoints against real controller using credentials from `.env`
  - Tests all 15 logs endpoints with proper request/response validation
  - Validates endpoint paths, HTTP methods, request bodies, and response structures against OpenAPI specs
  - Tests error cases (invalid tokens, missing params, etc.) with proper status code verification
  - Gracefully skips tests if controller is unavailable (CI/CD friendly)
  - New npm script `test:integration:api` for running integration tests

- **Logger Service Refactoring** - Improved code organization and maintainability
  - Split `LoggerService` into modular structure following API layer pattern
  - New `src/services/logger/logger-chain.ts` - LoggerChain class for method chaining
  - New `src/services/logger/logger-context.ts` - Context extraction utilities (JWT, metadata, request)
  - New `src/services/logger/index.ts` - Barrel export for logger modules
  - Reduced main `logger.service.ts` from 866 lines to under 500 lines (code size compliance)
  - Maintains backward compatibility (no breaking changes to public API)

### Changed

- **Error Logging** - Enhanced error logging across all API layer files
  - All API files now use `extractErrorInfo()` and `logErrorWithContext()` for structured error logging
  - Error logs include correlation ID prefixes: `[MisoClient] [correlation-id] Error details`
  - Authentication errors have special handling with detailed context (authFlow: 'token_validation_failed')
  - Enhanced audit logs include structured error info (errorType, errorCategory, httpStatusCategory)

- **Filter Parsing** - Unified JSON format replaces colon-separated format
  - Filter parser now accepts JSON format only: `{"field": {"op": value}}`
  - Supports 12 operators: `eq`, `neq`, `in`, `nin`, `gt`, `lt`, `gte`, `lte`, `contains`, `like`, `isNull`, `isNotNull`
  - FilterBuilder outputs JSON format (URL-encoded) in query strings
  - Comprehensive validation with helpful error messages including examples

- **Server Error Handling** - Standardized error handling patterns
  - All route handlers use `asyncHandler()` wrapper (no manual try-catch needed)
  - All errors automatically formatted as RFC 7807 Problem Details
  - Error logger uses MisoClient logger with `forRequest()` for automatic context extraction
  - Consistent error responses across all routes with correlation IDs

- **Frontend Error Handling** - Centralized error handling patterns
  - All components use shared error handling utilities
  - RFC 7807 compliant error parsing with `parseError()` utility
  - Consistent error message extraction with `getErrorMessage()` and `getErrorStatus()`
  - Input validation integrated into authorization testing hooks

- **API Layer Cleanup** - Removed duplicate code and improved code quality
  - Removed duplicate roles/permissions methods from `AuthApi` class
  - Removed `getRoles()`, `refreshRoles()`, `getPermissions()`, `refreshPermissions()` from `AuthApi`
  - Services now use dedicated `RolesApi` and `PermissionsApi` classes (DRY principle)
  - Removed unused endpoint constants and type imports from `AuthApi`
  - Updated class JSDoc to reflect removed methods

- **Error Handling Improvements** - Fixed duplicate throw statements across API layer
  - Removed duplicate `throw error;` statements from `auth.api.ts`, `roles.api.ts`, `permissions.api.ts`
  - Fixed duplicate throws in `logs-create.api.ts` and `logs-list.api.ts`
  - Improved error handling consistency across all API files

### Fixed

- **Server Error Handling** - Fixed logic bug in server.ts (dead code removed)
- **Server Logging** - Fixed inconsistent logging format (now uses MisoClient logger)
- **Server Error Responses** - Fixed non-RFC 7807 error responses (now uses `handleRouteError()`)
- **Frontend Component Size** - Fixed large component files exceeding 500-line limit
  - ApiTestingPage: 589 → 79 lines (87% reduction)
  - ConfigurationPage: 382 → 283 lines (26% reduction)
- **Frontend Error Handling** - Fixed duplicate error handling logic across components
- **Frontend Type Safety** - Fixed loose error typing with centralized type definitions
- **Code Size Compliance** - Fixed logger service file size violation
  - Refactored `LoggerService` from 866 lines to under 500 lines
  - Split into focused modules: logger-chain.ts, logger-context.ts, index.ts
  - Maintains all functionality while improving maintainability
- **API Endpoint Validation** - Validated all endpoints against OpenAPI specifications
  - Verified all 24 auth endpoints match OpenAPI spec paths and HTTP methods
  - Verified all 15 logs endpoints match OpenAPI spec with proper request/response structures
  - Confirmed audit logs include required fields (entityType, entityId, action) in data object
  - Validated client token endpoints use correct paths (`/api/v1/auth/token` for legacy, `/api/v1/auth/client-token` for frontend)

### Technical

- **New utility files**:
  - `src/utils/error-extractor.ts` - Error extraction utility (172 lines)
  - `src/utils/console-logger.ts` - Enhanced console logger (72 lines)
  - `src/utils/error-handler.ts` - Frontend error handling utilities (175 lines)
  - `src/utils/validation.ts` - Frontend input validation utilities (139 lines)
  - `src/types/errors.ts` - Frontend error type definitions (25 lines)
  - `src/types/api.ts` - Frontend API type definitions (63 lines)

- **Test coverage**:
  - Error extraction utility: 18 tests (`tests/unit/utils/error-extractor.test.ts`)
  - Console logger utility: 12 tests (`tests/unit/utils/console-logger.test.ts`)
  - Logger getter methods: 31 tests (`tests/unit/services/logger-getter-methods.test.ts`)
  - Filter utilities: 68 tests (`tests/unit/filter.utils.test.ts`)
  - Frontend error handler: 21 tests (`server/frontend/src/utils/__tests__/error-handler.test.ts`)
  - Frontend validation: 43 tests (`server/frontend/src/utils/__tests__/validation.test.ts`)
  - Integration tests: Comprehensive tests for all 39 endpoints (`tests/integration/api-endpoints.integration.test.ts`)
  - Total: 193+ new tests added, all passing

- **New logger module structure**:
  - `src/services/logger/logger-chain.ts` - LoggerChain class (method chaining support)
  - `src/services/logger/logger-context.ts` - Context extraction utilities
  - `src/services/logger/index.ts` - Barrel export
  - `src/services/logger.service.ts` - Core LoggerService class (reduced to <500 lines)

- **Code quality**:
  - All new utilities follow camelCase naming convention
  - All public methods have JSDoc comments with parameter types, return types, and examples
  - File sizes within limits (all files ≤500 lines)
  - Method sizes within limits (all methods ≤30 lines)
  - Zero linting errors or warnings
  - Proper error handling with try-catch for all async operations
  - Removed duplicate code (roles/permissions methods from AuthApi)
  - Fixed duplicate throw statements across API layer
  - All endpoints validated against OpenAPI specs

- **Documentation**:
  - Updated `docs/reference-services.md` with logger getter methods documentation
  - Updated `docs/reference-utilities.md` with filter JSON format examples
  - Updated `server/README.md` with factory function pattern and error logger configuration
  - Updated `docs/examples/express-middleware.md` with error logger configuration examples
  - Updated `AuthApi` class JSDoc to remove references to removed methods
  - Added integration test documentation explaining test structure and requirements

## [3.6.0] - 2024-12-31

### Added

- **API Response Validation** - Runtime validation for API response structures
  - New `validateSuccessResponse<T>()` type guard for standard success responses
  - New `validatePaginatedResponse<T>()` type guard for paginated responses
  - New `validateErrorResponse()` type guard for error responses (re-exports existing validation)
  - New `getResponseType()` utility to determine response type (success, paginated, error)
  - Response validation utilities in `src/utils/response-validator.ts` with comprehensive type guards
  - All validation functions use TypeScript type guards for proper type narrowing
  - Detailed validation error messages for debugging response structure mismatches

- **Response Validation Configuration** - Configurable validation control
  - New `validateResponses?: boolean` configuration option in `MisoClientConfig`
  - Environment variable support: `MISO_VALIDATE_RESPONSES` (defaults to `true` in development, `false` in production)
  - Validation is opt-in and backward compatible (doesn't break existing code)
  - Non-breaking validation failures (logs warnings instead of throwing errors)

### Changed

- **HTTP Client Response Validation** - Enhanced HTTP client with response structure validation
  - `InternalHttpClient` now validates all API responses when `validateResponses` is enabled
  - All HTTP methods (`get`, `post`, `put`, `delete`, `request`, `authenticatedRequest`) validate responses
  - Validation checks for standard success response format: `{ success: boolean, data?: T, message?: string, timestamp: string }`
  - Validation checks for paginated response format: `{ data: T[], meta: {...}, links: {...} }`
  - Validation handles both nested and flat response formats (backward compatibility)
  - Validation failures log warnings with endpoint URL, expected structure, and actual response
  - Graceful error handling - validation failures don't break existing functionality

### Fixed

- **Circuit breaker priority** - Fixed critical ordering issue where circuit breaker check now occurs before cache check
  - Circuit breaker check moved before cache and pending request checks to prevent requests to failing endpoints
  - Ensures failed endpoints are blocked even if cache is cleared, preventing unnecessary API calls during failures
  - Improved error consistency by using `throw` instead of `Promise.reject()` for circuit breaker errors

- **Cache key generation** - Fixed cache key generation to ensure HTTP method is always included
  - Cache key now explicitly includes HTTP method from method parameter to ensure consistency
  - Prevents potential cache key collisions when method might be undefined in options
  - Ensures proper cache key generation for all HTTP methods (GET, POST, PUT, DELETE, etc.)

### Technical

- **New utility file**: `src/utils/response-validator.ts` - Response validation utilities (174 lines)
  - Type guard functions for runtime type checking
  - Support for success, paginated, and error response formats
  - Comprehensive JSDoc documentation for all public functions
  - Proper TypeScript type narrowing with type guards

- **Test coverage**:
  - Comprehensive tests in `tests/unit/utils/response-validator.test.ts` (413 lines)
  - 36 test cases covering valid/invalid responses, edge cases, and backward compatibility
  - Test coverage: **96.53%** (exceeds ≥80% requirement)
    - Statements: 96.53% (167/173)
    - Branches: 91.83% (45/49)
    - Functions: 100% (4/4)
    - Lines: 96.53% (167/173)
  - All tests passing with execution time < 0.5 seconds

- **Configuration updates**:
  - Added `validateResponses?: boolean` to `MisoClientConfig` interface
  - Added `MISO_VALIDATE_RESPONSES` environment variable support in config loader
  - Defaults to `true` in development, `false` in production for performance

- **Code quality**:
  - All validation functions follow camelCase naming convention
  - All public functions have JSDoc comments with parameter types and return types
  - File size: 174 lines (≤500 lines requirement met)
  - Method sizes: ≤30 lines (≤20-30 lines requirement met)
  - Zero linting errors or warnings
  - Proper error handling with try-catch for all async operations

## [3.4.1] - 2025-12-30

### Fixed

- **Token validation caching** - Improved caching strategy for token validation
  - Enhanced cache key generation using SHA-256 hash of token for security
  - Smart TTL calculation based on token expiration with safety buffer
  - Minimum TTL enforcement to prevent excessive API calls
  - Better cache invalidation handling

### Changed

- **Error handling** - Enhanced error handling and logging for token retrieval
  - Added detailed error responses for timeout scenarios in client token endpoint
  - Updated AuthService to use shorter timeout for axios requests (aligns with handler timeout)
  - Improved logging for token retrieval processes with controller URL details
  - Integrated controller URL resolution in environment token utility for consistent URL handling

### Technical

- **Dependencies** - Updated dependencies and improved linting configuration
  - Removed unnecessary "peer" flags from package-lock.json
  - Updated linting scripts to ignore declaration files for better efficiency
  - Updated package dependencies for improved functionality and performance

## [3.4.0] - 2025-12-24

### Added

- **Local Token Validation** - JWKS-based JWT validation without API calls
  - New `validateTokenLocal()` method for local JWT signature verification
  - Supports Keycloak tokens and delegated OAuth provider tokens
  - Dual-layer caching: JWKS keys (1 hour) + validation results (1 minute)
  - `skipResultCache` option for high-security scenarios
  - Auto-detection of token type based on issuer claim
  - New `TokenValidationService` exported for advanced usage

- **Keycloak Configuration** - Native Keycloak integration
  - New `keycloak` config option in `MisoClientConfig`
  - `setKeycloakConfig()` method for runtime configuration
  - Audience validation support (opt-in via `verifyAudience`)

- **Cache Management** - Fine-grained cache control
  - `clearJwksCache(uri?)` - Clear JWKS key cache
  - `clearValidationCache()` - Clear validation result cache
  - `clearAllTokenCaches()` - Clear all caches

### Changed

- **Package Distribution** - Added CHANGELOG.md to npm package files

### Dependencies

- Added `jose` ^5.9.6 for JWT/JWKS operations

## [3.3.0] - 2025-12-23

### Added

- **Centralized API layer** - Typed interfaces for all controller API calls
  - New API layer in `src/api/` with domain-specific API classes (`AuthApi`, `RolesApi`, `PermissionsApi`, `LogsApi`)
  - `ApiClient` class wraps `HttpClient` and organizes APIs by domain
  - Centralized endpoint URLs as constants in each API class for maintainability
  - All API request/response types use interfaces (not types) with camelCase naming convention
  - Services can optionally use `ApiClient` instead of direct `HttpClient` calls (gradual migration pattern)
  - Improved type safety and code organization for controller API interactions
  - API classes are composed from specialized sub-modules to keep file sizes manageable

### Changed

- **Token validation enhancements** - Improved token acceptance criteria
  - Updated token validation logic to accept both JWT and non-JWT token formats
  - Enhanced validation to ensure tokens are non-empty and of reasonable length
  - Improved error handling for token validation failures
  - Updated unit tests to reflect changes in token acceptance criteria

- **OAuth callback handling** - Enhanced error feedback
  - Updated error handling in `handleOAuthCallback()` to provide clearer feedback on token validation failures
  - Improved documentation for token validation and OAuth handling

- **Service dependencies** - Optional API client support
  - Services can now optionally include `ApiClient` for typed API access
  - Allows for gradual migration from direct `HttpClient` usage to typed API layer
  - Maintains backward compatibility with existing service implementations

### Technical

- **New API layer structure**:
  - `src/api/index.ts` - Main `ApiClient` class
  - `src/api/auth.api.ts` - Authentication API (composed from sub-modules)
  - `src/api/roles.api.ts` - Roles API
  - `src/api/permissions.api.ts` - Permissions API
  - `src/api/logs.api.ts` - Logs API
  - `src/api/types/` - API request/response type definitions

- **Test coverage**:
  - Updated mock patterns to include `ApiClient` for testing purposes
  - Enhanced unit tests for token validation with new acceptance criteria

- **Documentation**:
  - Added API layer pattern documentation to project rules
  - Updated usage examples to demonstrate API layer pattern
  - Enhanced documentation for token validation and OAuth handling

## [3.2.5] - 2025-12-22

### Added

- **Indexed logging fields** - Standardized indexed fields for improved query performance and observability
  - New `extractLoggingContext()` utility function in `src/utils/logging-helpers.ts`
  - Added indexed context fields to `LogEntry` interface: `sourceKey`, `sourceDisplayName`, `externalSystemKey`, `externalSystemDisplayName`, `recordKey`, `recordDisplayName`
  - Added credential context fields: `credentialId`, `credentialType`
  - Added request/response metrics: `requestSize`, `responseSize`, `durationMs`
  - Added error classification fields: `errorCategory`, `httpStatusCategory`
  - New `LoggerChain` methods: `withIndexedContext()`, `withCredentialContext()`, `withRequestMetrics()`
  - Exported types: `IndexedLoggingContext`, `HasKey`, `HasExternalSystem`
  - Improves query performance and root-cause analysis for audit logs

- **Request context auto-extraction** - Automatic extraction of logging context from Express Request objects
  - New `extractRequestContext()` utility function in `src/utils/request-context.ts`
  - New `withRequest()` method on `LoggerChain` for automatic context extraction
  - New `forRequest()` method on `LoggerService` for request-based logging
  - Automatically extracts: IP address, HTTP method, path, user-agent, correlation ID, user from JWT, session ID, request ID
  - Handles proxy IPs via `x-forwarded-for` header
  - Reduces logging code from 10-15 lines to 2-3 lines per log call
  - Exported `RequestContext` interface and `extractRequestContext` function

- **Token validation caching** - Caching for token validation to reduce API calls
  - Cache validation results by userId with 15-minute TTL (configurable via `config.cache?.tokenValidationTTL`)
  - Cache key format: `token:${userId}` (consistent with roles/permissions caching)
  - Automatic cache invalidation on logout (clears cache even if logout returns 400)
  - New `clearTokenCache()` method in `AuthService` for manual cache clearing
  - Extracts userId from JWT token before API call (avoids unnecessary validate API call)
  - Graceful fallback to API call on cache failures
  - Uses `CacheService` instead of `RedisService` for consistency

- **User token refresh** - Token refresh functionality for secure token renewal
  - New `refreshToken()` method in `AuthService` for backend applications
  - New `onTokenRefresh` callback support in `DataClient` for frontend applications
  - Automatic token refresh on 401 errors in DataClient with retry logic
  - New `RefreshTokenResponse` interface with `accessToken`, `refreshToken`, `expiresIn`, `expiresAt`
  - Exposed `refreshToken()` method in `MisoClient` class
  - Prevents infinite retry loops with `tokenRefreshAttempted` flag
  - Refresh tokens never stored in browser localStorage (security requirement)

- **OAuth callback handler** - ISO 27001 compliant OAuth callback handling with hash fragments
  - New `handleOAuthCallback()` function in `src/utils/data-client-auth.ts`
  - New `handleOAuthCallback()` method in `DataClient` class
  - Extracts tokens from URL hash fragments (`#token=...`) instead of query parameters
  - Immediate hash cleanup (< 100ms) to prevent token exposure
  - Token format validation (JWT format check)
  - HTTPS enforcement in production environments
  - Supports multiple parameter names: `token`, `access_token`, `accessToken`
  - Auto-calls on DataClient initialization in browser environments
  - Secure error handling without exposing tokens

### Changed

- **LoggerService enhancements** - Enhanced logging capabilities with indexed fields
  - Updated `ClientLoggingOptions` interface with indexed context fields
  - Updated `LogEntry` interface with indexed fields for fast queries
  - Enhanced `LoggerChain` fluent API with new context methods
  - Improved developer experience with automatic request context extraction

- **AuthService improvements** - Enhanced authentication service with caching
  - Updated constructor to accept `CacheService` instead of `RedisService`
  - Added `extractUserIdFromToken()` private method for JWT extraction
  - Enhanced `validateToken()` method with caching logic
  - Updated `logout()` method to clear token cache on logout

- **DataClient enhancements** - Improved token refresh and OAuth handling
  - Added `refreshUserToken()` private method for token refresh
  - Enhanced 401 error handling with automatic token refresh and retry
  - Updated `redirectToLogin()` documentation for hash fragment flow
  - Improved OAuth callback handling with security measures

### Fixed

- **Token validation performance** - Reduced API calls through caching
  - Token validation now uses cache to avoid unnecessary controller API calls
  - Cache hit significantly improves performance for repeated validations

- **OAuth security** - Improved security for OAuth callback flow
  - Tokens extracted from hash fragments (not sent to server, not in logs)
  - Immediate cleanup prevents token exposure in address bar
  - HTTPS enforcement prevents token transmission over HTTP in production

### Technical

- **New utility files**:
  - `src/utils/logging-helpers.ts` - Logging context extraction utility (91 lines)
  - `src/utils/request-context.ts` - Request context extraction utility (102 lines)

- **Test coverage**:
  - Comprehensive tests for logging helpers (15 tests)
  - Comprehensive tests for request context extraction (33 tests)
  - Enhanced tests for token caching (80 tests total in auth.service.test.ts)
  - Comprehensive tests for token refresh (17 AuthService + 15 DataClient tests)
  - Comprehensive tests for OAuth callback handler (34 tests)

- **Type definitions**:
  - Added `RefreshTokenResponse` interface to `src/types/config.types.ts`
  - Added `tokenValidationTTL?: number` to cache config type
  - Added `onTokenRefresh` callback to `DataClientConfig` interface

- **Exports updated**:
  - `src/index.ts` - Exports `extractLoggingContext`, `IndexedLoggingContext`, `HasKey`, `HasExternalSystem`
  - `src/index.ts` - Exports `extractRequestContext`, `RequestContext`
  - `src/index.ts` - Exports `refreshToken()` method in `MisoClient`

## [3.2.0] - 2025-12-22

### Added

- **Circuit breaker for HTTP logging** - Prevents infinite retry loops when logging service is unavailable
  - Added circuit breaker pattern to `LoggerService` and `AuditLogQueue`
  - Automatically disables HTTP logging after 3 consecutive failures
  - Circuit breaker opens for 60 seconds after failures, then resets
  - Prevents performance degradation when controller logging endpoint is unavailable
  - Gracefully handles network errors and server unavailability

- **DataClient redirect utilities** - Comprehensive redirect handling for login flows
  - New `data-client-redirect.ts` utility module with robust redirect logic
  - Enhanced `redirectToLogin()` with comprehensive error handling
  - URL validation prevents dangerous redirects (javascript:, data:, etc.)
  - User-friendly error messages for network, CORS, and authentication errors
  - Proper timeout handling (30 seconds) to prevent hanging requests
  - Only redirects when controller returns valid login URL (no fallback redirects on error)
  - Supports both nested (`data.loginUrl`) and flat (`loginUrl`) response formats

- **Client token expiration checking** - Enhanced token validation with JWT expiration support
  - Improved `getClientToken()` to check JWT expiration claims when expiration timestamp is missing
  - Decodes JWT tokens to extract `exp` claim for expiration validation
  - Better logging for debugging token expiration issues
  - Handles missing expiration timestamps gracefully
  - Automatically removes expired tokens from cache

- **Auto-initialization improvements** - New utility for accessing cached configuration
  - New `getCachedDataClientConfig()` function exported from `src/index.ts`
  - Allows reading cached DataClient configuration without re-initializing
  - Useful for accessing configuration values in application code
  - Returns cached config or null if not found or expired

- **Controller URL validation utility** - Exported URL validation function
  - `validateUrl()` function now exported from `controller-url-resolver.ts`
  - Validates HTTP/HTTPS URLs with comprehensive JSDoc documentation
  - Useful for validating URLs before use in application code
  - Exported from `src/index.ts` for public use

### Changed

- **Documentation restructure** - Improved documentation organization and clarity
  - New reference documentation structure with dedicated files for each major component
  - Added `docs/reference-authentication.md` - Comprehensive authentication guide
  - Added `docs/reference-authorization.md` - RBAC and permissions documentation
  - Added `docs/reference-dataclient.md` - Complete DataClient API reference
  - Added `docs/reference-errors.md` - Error handling and troubleshooting guide
  - Added `docs/reference-misoclient.md` - MisoClient API reference
  - Added `docs/reference-services.md` - Service layer documentation
  - Added `docs/reference-types.md` - TypeScript type definitions reference
  - Added `docs/reference-utilities.md` - Utility functions documentation
  - Enhanced examples with improved clarity and error handling
  - Updated all example files with corrected import paths

- **DataClient enhancements** - Improved robustness and developer experience
  - Enhanced DataClient configuration and performance optimizations
  - Improved authorization examples and documentation
  - Better error handling in example code

- **Audit logging error handling** - Improved handling of network errors in audit logging
  - Enhanced error detection for network errors (ECONNREFUSED, ENOTFOUND, ERR_CONNECTION_REFUSED)
  - Silently skips audit logging for expected network errors (server unavailable, misconfigured)
  - Prevents error noise in development and demo environments
  - Better error classification and handling

### Fixed

- **DataClient metrics** - Fixed handling of missing response times in metrics
  - Modified `getMetrics()` method to handle cases where `responseTimes` may be undefined
  - Ensures robust performance metrics retrieval without errors

- **Example imports** - Fixed import paths in all example files
  - Updated example imports for clarity and proper error handling
  - Corrected script source references in demo applications

- **Cache service test handling** - Fixed cleanup interval keeping process alive in tests
  - Added `unref()` to cleanup interval in `CacheService` to prevent tests from hanging
  - Ensures Node.js process can exit cleanly after tests complete
  - Important for CI/CD environments and test suites

### Removed

- **Performance logging** - Removed deprecated performance logging functionality
  - Eliminated all performance logging code from the codebase
  - Removed PerformanceMetrics interface and related methods
  - Removed performance tracking logic from logger service
  - Functionality replaced by OpenTelemetry integration

### Technical

- **Code quality improvements** - Enhanced development workflow and configuration
  - Updated ESLint and Jest configurations for improved testing and code quality
  - Enhanced configuration files and scripts for better development workflow
  - Improved .gitignore patterns
  - Updated package.json for testing enhancements

- **New utility file**: `src/utils/data-client-redirect.ts` - Comprehensive redirect handling
  - Extracted redirect logic from DataClient into dedicated utility module
  - 424 lines of robust redirect handling with comprehensive error handling
  - URL validation, timeout handling, and user-friendly error messages
  - Proper separation of concerns for better maintainability

## [3.1.2] - 2025-12-15

### Changed

- **DataClient refactoring** - Improved code organization and maintainability
  - Extracted request execution logic into separate utility modules
  - Split DataClient into focused utility files: `data-client-request.ts`, `data-client-auth.ts`, `data-client-cache.ts`, `data-client-utils.ts`
  - Improved code organization and separation of concerns
  - Reduced code complexity in main DataClient class

### Fixed

- **TypeScript error handling** - Fixed TypeScript error in retry logic
  - Fixed type checking for error constructor name in authentication error detection
  - Improved error type safety in retry logic

### Technical

- **Code quality improvements** - Significant refactoring for better maintainability
  - Reduced DataClient.ts from ~1600 lines to ~500 lines through modularization
  - Improved test coverage and organization
  - Better separation of concerns between authentication, caching, and request execution

## [3.1.1] - 2025-12-15

### Fixed

- **DataClient retry logic** - Improved handling of 401 authentication errors in retry logic
  - Enhanced error type detection to prevent retries on authentication errors
  - Added explicit checks for AuthenticationError instances to ensure 401/403 errors are not retried
  - Improved statusCode extraction from error objects for more reliable retry decisions

## [3.1.0] - 2025-12-15

### Added

- **Public and Private Controller URL Support** - Separate URLs for browser and server environments
  - New `controllerPublicUrl` configuration option for browser/Vite environments (accessible from internet)
  - New `controllerPrivateUrl` configuration option for server environments (internal network access)
  - New `resolveControllerUrl()` utility function that automatically detects environment and selects appropriate URL
  - New `isBrowser()` utility function for environment detection (checks for window, localStorage, fetch globals)
  - Environment variable support: `MISO_WEB_SERVER_URL` (maps to `controllerPublicUrl` for browser)
  - Environment variable support: `MISO_CONTROLLER_URL` (maps to `controllerPrivateUrl` for server, maintains backward compatibility)
  - Automatic URL resolution based on environment:
    - Browser environment: Uses `controllerPublicUrl` → falls back to `controllerUrl`
    - Server environment: Uses `controllerPrivateUrl` → falls back to `controllerUrl`
  - URL validation ensures resolved URLs are valid HTTP/HTTPS URLs
  - Clear error messages when no URL is configured

### Changed

- **InternalHttpClient** - Now uses `resolveControllerUrl()` for automatic URL resolution
  - Constructor uses resolved URL instead of hardcoded `config.controllerUrl`
  - Client token fetch uses resolved URL for temporary axios instance
  - Maintains backward compatibility with existing `controllerUrl` configuration

- **AuthService** - Now uses `resolveControllerUrl()` for axios instance creation
  - Automatically selects appropriate URL based on environment
  - Maintains backward compatibility with existing configurations

- **Config Loader** - Enhanced environment variable parsing
  - `MISO_WEB_SERVER_URL` loads into `controllerPublicUrl` (browser/public)
  - `MISO_CONTROLLER_URL` loads into `controllerPrivateUrl` (server/private) and `controllerUrl` (backward compatibility)
  - Maintains existing behavior for applications using `MISO_CONTROLLER_URL`

- **Documentation** - Updated configuration documentation
  - Added sections for public/private URL configuration in `docs/configuration.md`
  - Added examples for browser and server setup patterns
  - Updated `docs/api-reference.md` with new utility functions and configuration options
  - Includes migration guide and usage examples

### Technical

- **New utility file**: `src/utils/controller-url-resolver.ts` - URL resolution with environment detection
  - `resolveControllerUrl()` function (35 lines, comprehensive JSDoc)
  - `isBrowser()` helper function (7 lines)
  - `validateUrl()` private helper function (7 lines)
  - 100% test coverage (28 tests in `tests/unit/controller-url-resolver.test.ts`)

- **Test coverage** - Comprehensive tests for URL resolution
  - Browser environment detection tests (mocked window, localStorage, fetch)
  - Server environment detection tests (no browser globals)
  - URL resolution priority tests (public → private → controllerUrl → error)
  - Backward compatibility tests (existing `controllerUrl` still works)
  - Environment variable parsing tests (`MISO_WEB_SERVER_URL`, `MISO_CONTROLLER_URL`)
  - URL validation tests (invalid URLs throw errors)
  - Updated `tests/unit/config-loader.test.ts` with 52 new test lines
  - Updated `tests/unit/http-client.test.ts` and `tests/unit/client.test.ts` with URL resolution tests

- **Exports updated**:
  - `src/index.ts` - Exports `resolveControllerUrl` and `isBrowser` utilities
  - Public API maintains camelCase naming convention

## [3.0.1] - 2025-12-14

### Fixed

- **DataClient audit logging bug** - Fixed 401 Unauthorized errors when audit logging unauthenticated requests
  - Added `hasClientToken()` and `hasAnyToken()` helper methods to check authentication status
  - `logAuditEvent()` now skips audit logging when no authentication token is available (user token OR client token)
  - Prevents circular dependency where login requests trigger audit logging that requires authentication
  - Gracefully handles audit logging errors without breaking main requests
  - Improved error handling for 401 errors in audit logging (silently skipped for unauthenticated requests)

### Changed

- **Documentation improvements** - Updated documentation files to match project style and improve clarity
  - `docs/api-reference.md` - Streamlined API documentation
  - `docs/configuration.md` - Reduced verbosity, focused on practical examples (reduced from ~1522 to ~785 lines)
  - `docs/data-client.md` - Improved clarity and consistency (reduced from ~1497 to ~926 lines)
  - `docs/examples.md` - Consolidated examples, removed redundancy (reduced from ~1014 to ~991 lines)
  - `docs/troubleshooting.md` - More action-oriented format, clearer solutions (reduced from ~965 to ~707 lines)
  - All documentation now follows consistent "You need to:" / "Here's how:" patterns
  - Removed jargon and technical verbosity
  - Added consistent "✅ Use standard .env parameters" patterns throughout

### Technical

- **Test coverage** - Added tests for audit logging skip behavior
  - Updated `tests/unit/data-client.test.ts` with 69 new lines of test coverage
  - Tests verify audit logging is skipped for unauthenticated requests
  - Tests verify audit logging still works for authenticated requests

## [3.0.0] - 2025-12-14

### Added

- **Configurable client token endpoint** - Customizable client token URI for authentication
  - New `clientTokenUri` configuration option in `MisoClientConfig` (defaults to `/api/v1/auth/token`)
  - Environment variable support: `MISO_CLIENT_TOKEN_URI`
  - Backward compatible with existing implementations
  - Used by `AuthService.getEnvironmentToken()` method

- **Origin validation for security** - CORS origin validation with wildcard port support
  - New `allowedOrigins` configuration option in `MisoClientConfig`
  - Environment variable support: `MISO_ALLOWED_ORIGINS` (comma-separated list)
  - Supports wildcard ports: `http://localhost:*` (matches any port)
  - New `validateOrigin()` utility function exported for use in miso-controller backend
  - Checks `origin` header first, falls back to `referer` header
  - Security-first approach: validates origin before calling controller

- **Server-side environment token wrapper** - Secure token fetching with origin validation
  - New `getEnvironmentToken()` server-side wrapper function
  - Validates request origin before calling controller
  - ISO 27001 compliant audit logging with masked client credentials
  - Logs error and audit events on validation failures
  - Exported from `src/index.ts` and `src/express/index.ts`

- **Client token decoding utility** - Extract application and environment info from tokens
  - New `extractClientTokenInfo()` utility function
  - Decodes JWT client tokens without verification (no secret available)
  - Supports multiple field name variations:
    - `application` or `app`
    - `environment` or `env`
    - `applicationId` or `app_id`
    - `clientId` or `client_id`
  - Returns `ClientTokenInfo` interface with optional fields
  - Exported from `src/index.ts` and `src/express/index.ts`

- **DataClient `getEnvironmentToken()` method** - Browser-side token fetching with caching
  - New public method for browser applications
  - Checks localStorage cache first (`miso:client-token` and `miso:client-token-expires-at`)
  - Fetches from backend endpoint if cache miss or expired
  - Uses `clientTokenUri` from config or defaults to `/api/v1/auth/client-token`
  - Supports absolute URLs and relative paths
  - Handles nested and flat response formats
  - ISO 27001 audit logging integration
  - Automatic cache expiration handling

- **DataClient `getClientTokenInfo()` method** - Extract token metadata in browser
  - New public method to extract application/environment info from client token
  - Checks cached token first, then config token
  - Returns `ClientTokenInfo` object or `null` if no token available
  - Useful for displaying current application/environment in UI
  - Handles decode errors gracefully

- **DataClient `logout()` method** - Logout functionality for browser applications
  - Calls controller logout API to invalidate server-side session
  - Clears authentication tokens from localStorage (all configured token keys)
  - Clears HTTP response cache
  - Redirects to logout URL or login page
  - Supports optional `redirectUrl` parameter for custom redirect after logout
  - Gracefully handles API failures (always clears local state)
  - SSR compatible (no-op in non-browser environments)

- **DataClient `logoutUrl` configuration** - Custom logout redirect URL
  - Optional `logoutUrl` property in `DataClientConfig`
  - Falls back to `loginUrl` config if not provided
  - Supports both relative paths and absolute URLs
  - Defaults to `/login` if neither `logoutUrl` nor `loginUrl` is configured

### Changed

- **AuthService `getEnvironmentToken()`** - Now uses configurable `clientTokenUri`
  - Changed from hardcoded `/api/v1/auth/token` to `this.config.clientTokenUri || '/api/v1/auth/token'`
  - Maintains backward compatibility (defaults to existing endpoint)
  - Existing error handling and correlation ID generation preserved

- **MisoClientConfig interface** - Added new configuration options
  - New optional property: `clientTokenUri?: string`
  - New optional property: `allowedOrigins?: string[]`

- **DataClient configuration** - Added `logoutUrl` option to `DataClientConfig` interface
  - New optional property: `logoutUrl?: string`
  - Follows same pattern as `loginUrl` configuration

### Technical

- **New utility files**:
  - `src/utils/origin-validator.ts` - Origin validation with wildcard port support
  - `src/utils/environment-token.ts` - Server-side wrapper with audit logging
  - `src/utils/token-utils.ts` - Client token decoding utility

- **New test files**:
  - `tests/unit/origin-validator.test.ts` - 22 tests covering origin validation
  - `tests/unit/token-utils.test.ts` - 20 tests covering token decoding
  - `tests/unit/environment-token.test.ts` - 10 tests covering server-side wrapper
  - Updated `tests/unit/data-client.test.ts` - Added 22 new tests
  - Updated `tests/unit/config-loader.test.ts` - Added 7 new tests
  - Updated `tests/unit/auth.service.test.ts` - Added 4 new tests

- **Exports updated**:
  - `src/index.ts` - Exports `validateOrigin`, `getEnvironmentToken`, `extractClientTokenInfo`, and types
  - `src/express/index.ts` - Exports same utilities for Express applications

- **Documentation updated**:
  - `docs/data-client.md` - Added sections for `getEnvironmentToken()` and `getClientTokenInfo()`
  - Includes browser usage examples, server-side route examples, configuration examples, and security best practices

## [2.2.1] - 2025-12-13

### Fixed

- **DataClient `redirectToLogin()`** - Fixed redirect to use controller login endpoint
  - Now calls controller's `/api/v1/auth/login` endpoint with redirect parameter
  - Properly constructs full redirect URL instead of relative path
  - Falls back to static loginUrl when misoClient is unavailable or controller call fails

### Changed

- **DataClient `redirectToLogin()`** - Enhanced with optional redirect URL parameter
  - Made method async to support controller API calls
  - Added optional `redirectUrl` parameter (defaults to current page URL)
  - Returns controller's login URL for proper OAuth flow handling

## [2.2.0] - 2025-12-13

### Added

- **DataClient Browser Wrapper** - Browser-compatible HTTP client wrapper around MisoClient
  - Enhanced HTTP client capabilities for React/front-end applications
  - ISO 27001 compliant audit logging with configurable levels (minimal, standard, detailed, full)
  - Automatic sensitive data masking using DataMasker before audit logging
  - Request/response interceptors for custom request/response transformation
  - Response caching with configurable TTL and cache size limits
  - Automatic retry logic with exponential backoff for retryable errors
  - Request deduplication for concurrent duplicate requests
  - Request metrics tracking (response times, error rates, cache hit rates)
  - Custom error types (NetworkError, TimeoutError, AuthenticationError)
  - Browser compatibility checks with SSR support
  - Token management from localStorage with multiple key support
  - Automatic login redirect on authentication errors
  - Support for all HTTP methods (GET, POST, PUT, PATCH, DELETE)
  - Request cancellation via AbortController
  - Per-request timeout support
  - Integration with MisoClient for authentication and audit logging
  - **Client Token Pattern** - Secure browser usage without exposing clientSecret
    - Support for server-provided client tokens (`clientToken`, `clientTokenExpiresAt`)
    - Token refresh callback pattern (`onClientTokenRefresh`) for browser applications
    - Automatic token refresh with proactive expiration handling (60s buffer)
    - Memory-only token storage (never persisted to localStorage)

### Changed

- **MisoClientConfig** - `clientSecret` is now optional when using client token pattern
  - Added `clientToken?: string` - Pre-obtained client token for browser usage
  - Added `clientTokenExpiresAt?: Date | string` - Token expiration tracking
  - Added `onClientTokenRefresh?: () => Promise<{ token: string; expiresIn: number }>` - Refresh callback
  - `InternalHttpClient` now supports both clientSecret (server-side) and clientToken (browser) patterns

## [2.1.2] - 2025-12-11

### Added

- **Express.js Utilities** - Complete set of utilities for building Express.js REST APIs
  - `ResponseHelper` - Standardized API response formatting (success, created, paginated, noContent, accepted)
  - `injectResponseHelpers` - Middleware to inject response helpers into Express Response
  - `asyncHandler` and `asyncHandlerNamed` - Automatic error handling for async route handlers
  - `ValidationHelper` - Common validation patterns (findOrFail, ensureNotExists, ensureOwnershipOrAdmin, etc.)
  - `AppError` - Application error class with RFC 7807 support
  - `handleRouteError` - Centralized error handling for Express routes
  - `setErrorLogger` - Injectable error logger for custom logging
  - `EncryptionUtil` - AES-256-GCM encryption utility (replaces EncryptionService)
  - Express Response type augmentation for TypeScript

- **Sort Utilities** - Client-side sorting helpers
  - `applySorting()` - Apply sorting to in-memory data arrays
  - `parseSortParams()` - Parse sort query parameters (already existed)

- **GitHub Workflows** - Manual release management
  - Manual Version Bump workflow - Bump version, create git tags, and GitHub Releases
  - Manual Publish to NPM workflow - Publish to npm with validation and verification

- **Package Configuration**
  - Express as optional peer dependency (^4.18.0 || ^5.0.0)
  - @types/express as dev dependency

- **Authentication API Updates**
  - `LoginResponse` and `LogoutResponse` types for standardized authentication responses
  - Updated `login()` method to make API call to `/api/v1/auth/login` with query parameters (redirect, state)
  - Updated `logout()` method to accept token parameter and make API call to `/api/v1/auth/logout`
  - Comprehensive test coverage for `response-middleware.ts` (100% coverage)

### Changed

- **Package Description** - Updated to include Express.js utilities
- **EncryptionService** - Replaced instance-based EncryptionService with static EncryptionUtil class
- **Workflow Strategy** - Removed automatic publish on push, added manual workflows for better control
- **Authentication Methods** - Breaking changes:
  - `login()` - Changed from synchronous method returning URL string to async method returning `LoginResponse` object
  - `logout()` - Now requires `{ token: string }` parameter and returns `LogoutResponse` object

### Removed

- Old automatic npm-publish workflow (replaced by manual workflows)
- EncryptionService class (replaced by EncryptionUtil)

## [2.0.0] - Previous Release

See git history for previous changes.
