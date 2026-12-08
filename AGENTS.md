# AGENTS.md

This repository publishes `@aifabrix/miso-client`, the TypeScript SDK for Miso Controller.
Start with [.cursor/rules/project-rules.mdc](.cursor/rules/project-rules.mdc) for its API,
authentication and test conventions. Use the root package scripts for the SDK and the
server-specific validation command when changing the demos.

Cursor reads the canonical `.cursor/skills/<name>/SKILL.md` files. Each skill declares an
`## Inputs` list. When a workflow has a specification under `.cursor/commands/`, maintain
its procedure there and link to it from the skill.

Run `pnpm run agent-skills:sync` after editing canonical skills. It generates Claude Code
pointers under `.claude/skills/`, the index below, and Codex pointers in
`${CODEX_HOME:-~/.codex}/skills/`. Use `pnpm run agent-skills:check` to check repository
drift without writing, and `pnpm run agent-skills:test` to test the generator. Edit the
canonical files and regenerate the adapters.

<!-- BEGIN GENERATED MISO-CLIENT SKILL INDEX -->
<!-- checksum: 3bc22249df58b3979acd0fe3e856f9758f5943a33956017ed17d7456e95d60c2 -->

<!-- prettier-ignore-start -->

## Task routes

Copied from `.cursor/rules/project-rules.mdc`. Open the listed file before starting the task; never guess rule file names.

| Task | Read |
| --- | --- |
| Review a plan before implementation | `$miso-client-validate-plan` |
| Verify implementation against its plan | `$miso-client-validate-implementation` |
| Diagnose SDK typecheck, lint or Jest failures | `$miso-client-validate-tests` |
| Review SDK code quality or architecture | `$miso-client-validate-code` |
| Qualify managed authentication with Miso | `$miso-client-managed-e2e` |
| Prepare release metadata | `$miso-client-repair-release` |
| Push a release branch for review | `$miso-client-push-release-branch` |
| Verify npm publication | `$miso-client-verify-release` |
| Maintain skills and agent adapters | `AGENTS.md` |

## Miso Client skills

Canonical workflows live in `.cursor/skills/<name>/SKILL.md`. Read the canonical file before running a skill.

- `$miso-client-managed-e2e` — Qualify TypeScript Miso Client authentication against the Miso managed-identity fixture or a designated deployed test environment. Use for managed, legacy coexistence or browser PKCE E2E work.
  - **Inputs:**
    - Target scope. Choose local E2E, the isolated Miso fixture, or a named deployed test environment.
    - Miso fixture checkout for isolated runs, or controller and issuer URLs plus a dedicated test identity for deployed checks.
- `$miso-client-push-release-branch` — Prepare a TypeScript Miso Client release branch, run release checks and open its review PR when authorized. Use for /push-release-branch.
  - **Inputs:**
    - Source branch, intended version and scoped changes.
    - User authorization for the release actions and optional silent mode.
- `$miso-client-repair-release` — Prepare local TypeScript Miso Client release metadata and check the package before a release. Use for /repair-release or a changelog and version repair.
  - **Inputs:**
    - Target release version or intended change level, and the scoped release diff.
- `$miso-client-validate-code` — Review TypeScript Miso Client source for architectural, API, quality and security regressions. Use for /validate-code or an SDK code audit.
  - **Inputs:**
    - Explicit file scope, commit range or working-tree diff.
    - Relevant behavior and public compatibility requirements.
- `$miso-client-validate-implementation` — Validate a TypeScript Miso Client implementation against its plan, run ordered gates, and synchronize the plan report. Use for /validate-implementation.
  - **Inputs:**
    - Plan number or path.
    - SDK checkout and any fixture or deployed evidence named by the plan.
- `$miso-client-validate-plan` — Review a TypeScript Miso Client plan before coding and reconcile scope, applicable rules, dependencies and validation requirements. Use for /validate-plan or a plan review.
  - **Inputs:**
    - Plan number or path under `.cursor/plans/`.
    - Governing epic, sibling contract, or user clarification when it affects scope.
- `$miso-client-validate-tests` — Diagnose and fix TypeScript Miso Client typecheck, lint and Jest failures with quiet repository scripts. Use for /validate-tests or to bring the SDK gate back to green.
  - **Inputs:**
    - Optional failing test, log, or affected SDK area.
- `$miso-client-verify-release` — Verify a TypeScript Miso Client npm publication against its intended version and GitHub release. Use when checking whether a release shipped.
  - **Inputs:**
    - Expected npm version, GitHub release tag or publication run.

<!-- prettier-ignore-end -->
<!-- END GENERATED MISO-CLIENT SKILL INDEX -->
