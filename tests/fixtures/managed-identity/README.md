# Managed identity contract

`sdk-oauth-contract.json` is the shared Miso 359 wire contract, copied byte for
byte from `packages/miso-controller/tests/fixtures/managed-identity/` in Miso.
Python SDK 49 uses the same fixture. Unit tests substitute only loopback URLs,
certificate fingerprints and signed token values. The managed live runner checks
byte parity against the supplied Miso checkout and fails if the fixture or SDK
adapter hook is missing.

Run after the SDK's ordered quality gates:

```bash
pnpm run test:e2e:managed /absolute/path/to/aifabrix-miso-359
```

This packs and installs the SDK in an isolated consumer, then invokes Miso's
existing disposable Keycloak/PostgreSQL fixture. It generates test certificates,
uses loopback ports and removes its containers and installed consumer on exit.
The adapter checks bootstrap, roles, certificate denial, actual renewal and denial
of the same cached bearer after committed grant revocation. Credentials remain
inside the fixture and adapter processes; stdout contains status markers only.

The current Miso hook passes Python's `-I` argument. `run-node-adapter.sh` adapts
that invocation to Node without changing the shared fixture. The runner clears
Node preload/module-path overrides and uses the installed package's public API.

A reviewed, published Miso fixture revision must be pinned when wiring this command
into Platform compatibility CI. Local validation uses the explicitly supplied
checkout; it does not invent a published pin or silently skip a missing fixture.
