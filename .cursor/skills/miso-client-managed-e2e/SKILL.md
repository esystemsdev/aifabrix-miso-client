---
name: miso-client-managed-e2e
description: >-
  Qualify TypeScript Miso Client authentication against the Miso managed-identity fixture or a
  designated deployed test environment. Use for managed, legacy coexistence or browser PKCE
  E2E work.
---

# Miso Client managed e2e

## Inputs

- Target scope. Choose local E2E, the isolated Miso fixture, or a named deployed test environment.
- Miso fixture checkout for isolated runs, or controller and issuer URLs plus a dedicated test identity for deployed checks.

Run `pnpm run test:e2e` after building for local regression proof. For the packed SDK against real
disposable Keycloak and PostgreSQL, follow the [fixture README](../../../tests/fixtures/managed-identity/README.md)
and run `pnpm run test:e2e:managed <miso-checkout>`. Check whether an issuance failure occurs
before the SDK adapter starts. Record temporary fixture changes and preserve separate evidence
for DEV03 or another user-selected deployment.

Use only the designated test identity and keep its signing key in its own protected mount. A
browser config or login response alone does not establish a successful user callback. Verify
legacy coexistence, signed acquisition, bootstrap, renewal and revocation as applicable. Report
outcomes and safe error categories without storing credentials or tokens.
