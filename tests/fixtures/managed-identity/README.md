# Managed identity contract fixtures

OAuth and receiver-policy JSON files mirror the Miso 359 working tree reviewed on 2026-12-07,
HEAD `c0c3651366e100228db30d5e55ea78e4759e5cd7`. Those files were modified/untracked there,
so this is a reviewed development contract, not a released Miso revision or Python parity claim.
Tests replace only fixture token values, clocks and local issuer URLs.

The tests cover ES256 private_key_jwt assertions, Bearer-only managed transport, unchanged legacy
transport, configuration-only bootstrap, receiver policy isolation and expiry. A passing local
issuer fixture is not live Keycloak qualification. The receiver handler's normal data envelope
and the raw shared policy object are both accepted with strict field/receiver checks.

The live runner uses the installed package's public API. Miso's disposable fixture starts its
own Keycloak and PostgreSQL test containers. The Node adapter requires Linux Bubblewrap
(`bwrap`) and binds the fixture-owned key read-only at `/mnt/miso-key/signing-key.pem` in a
private mount namespace. The key stays in the fixture directory on the host. This runner does
not connect to an existing controller deployment.

```bash
pnpm run test:e2e:managed /absolute/path/to/qualified-miso-fixture
```

A reviewed published Miso fixture revision, live Keycloak qualification and matching Python
fixtures are required for cross-repository release qualification. The browser PKCE fixture from the Miso 359 checkout is also copied here and exercised by the SDK browser tests.

For local signing-key encryption/diagnostic E2E without a deployed app or client
secret, build and run `pnpm run test:e2e:key-encryption`. See the
[manual test guide](../../manual/README.md#key-authenticated-encryption-e2e) for
Linux Bubblewrap/OpenSSL prerequisites, covered scenarios and qualification limits.
