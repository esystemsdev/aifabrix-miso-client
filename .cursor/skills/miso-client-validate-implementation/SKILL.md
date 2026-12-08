---
name: miso-client-validate-implementation
description: >-
  Validate a TypeScript Miso Client implementation against its plan, run ordered gates, and
  synchronize the plan report. Use for /validate-implementation.
---

# Miso Client validate implementation

## Inputs

- Plan number or path.
- SDK checkout and any fixture or deployed evidence named by the plan.

Follow [validate-implementation](../../commands/validate-implementation.md) from the SDK root.
Keep quality gates in the plan's required order and stop at the first failure. Record package,
local E2E and deployed evidence separately. Mark a task complete when its actual acceptance
criteria are met. Preserve open cross-repo and retirement work in the dated report.
