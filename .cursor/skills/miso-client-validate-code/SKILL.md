---
name: miso-client-validate-code
description: >-
  Review TypeScript Miso Client source for architectural, API, quality and security
  regressions. Use for /validate-code or an SDK code audit.
---

# Miso Client validate code

## Inputs

- Explicit file scope, commit range or working-tree diff.
- Relevant behavior and public compatibility requirements.

Follow [validate-code](../../commands/validate-code.md), using its scoped checks first. Review
both credential paths when changing managed auth. Check request target confinement, signature and
policy boundaries, and browser imports. Verify proposed findings against a reachable call path
and report concrete file locations and behavior.
