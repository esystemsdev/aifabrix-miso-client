---
name: miso-client-validate-tests
description: >-
  Diagnose and fix TypeScript Miso Client typecheck, lint and Jest failures with quiet
  repository scripts. Use for /validate-tests or to bring the SDK gate back to green.
---

# Miso Client validate tests

## Inputs

- Optional failing test, log, or affected SDK area.

Follow [validate-tests](../../commands/validate-tests.md) and read the silent logs under
`.temp/validation/` before rerunning a failure. For change-specific diagnostics, run the focused
Jest files first, then finish the repository gate. Run `pnpm run agent-skills:check` and
`pnpm run agent-skills:test` when skill sources or sync tooling changed. For demo server changes
use [validate-server-tests](../../commands/validate-server-tests.md).
