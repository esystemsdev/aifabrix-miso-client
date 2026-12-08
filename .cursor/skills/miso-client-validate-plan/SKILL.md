---
name: miso-client-validate-plan
description: >-
  Review a TypeScript Miso Client plan before coding and reconcile scope, applicable rules,
  dependencies and validation requirements. Use for /validate-plan or a plan review.
---

# Miso Client validate plan

## Inputs

- Plan number or path under `.cursor/plans/`.
- Governing epic, sibling contract, or user clarification when it affects scope.

Follow [validate-plan](../../commands/validate-plan.md). Resolve conflicting sequencing against
the user's direction and the governing plan. Check actual files and scripts before writing the
validation report. Record unresolved dependencies and distinguish readiness from proof that code
was implemented.
