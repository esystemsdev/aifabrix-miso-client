---
name: iso logging audit plan
overview: Validate and harden audit logging, centralized error traceability, and REST API reliability to meet ISO-aligned expectations in this SDK.
todos:
  - id: baseline-gap-matrix
    content: Create requirement-to-implementation gap matrix for audit, errors, traceability, and API reliability.
    status: completed
  - id: traceability-propagation
    content: Plan and implement correlation/application/user/environment propagation consistency, especially outbound HTTP correlation.
    status: in_progress
  - id: error-logging-standardization
    content: Standardize centralized RFC 7807 error logging contract and add regression tests.
    status: completed
  - id: audit-coverage
    content: Close missing audit event coverage in Controller/Dataplane paths and validate schema consistency.
    status: in_progress
  - id: log-level-policy
    content: Define and enforce ISO-aligned log level policy with masking guarantees.
    status: completed
  - id: api-reliability-tests
    content: Expand REST API reliability tests for 4xx/5xx, timeout/retry, malformed payload, rate-limit, and concurrency scenarios.
    status: in_progress
  - id: compliance-verification
    content: Define exit checklist and collect evidence from tests and documentation updates.
    status: in_progress
  - id: sdk-consumer-impact
    content: Document required consumer-side changes if SDK contracts/behavior change; fill during implementation.
    status: completed
isProject: false
---

# ISO-Aligned Logging, Audit, and API Reliability Plan

## Scope and Target Outcome

Ensure we can confidently demonstrate complete auditability, structured/traceable error logging, and reliable REST API behavior across Controller and Dataplane flows, with traceability by application, user, and environment.

## Rules and Standards

This plan must comply with [Project Rules](.cursor/rules/project-rules.mdc) and the following applicable sections:

- **[Architecture Patterns](.cursor/rules/project-rules.mdc#architecture-patterns)** - applies because the plan changes service logging flows, HTTP behavior, and middleware contracts.
- **[Code Style](.cursor/rules/project-rules.mdc#code-style)** - applies because contract/type changes and error handling conventions must remain consistent in public APIs.
- **[Testing Conventions](.cursor/rules/project-rules.mdc#testing-conventions)** - applies because the plan expands reliability and regression testing scope.
- **[Security Guidelines](.cursor/rules/project-rules.mdc#security-guidelines)** - applies because logging/audit changes must preserve masking and token safety.
- **[Code Size Guidelines](.cursor/rules/project-rules.mdc#code-size-guidelines)** - applies because implementation may touch large files and requires maintainable method/file boundaries.
- **[Documentation](.cursor/rules/project-rules.mdc#documentation)** - applies because consumer-visible logging or contract changes require clear migration guidance.
- **[Critical Rules](.cursor/rules/project-rules.mdc#critical-rules)** - applies because RFC 7807, Redis fallback checks, and secure token/logging behavior are mandatory.

Key requirements extracted for this plan:

- Keep RFC 7807 error handling and `application/problem+json` behavior consistent and centralized.
- Preserve secure token handling (`x-client-token`, bearer user token), and never expose secrets in logs.
- Use async `try/catch` patterns and safe fallbacks (especially for Redis-dependent flows).
- Maintain test depth for success + failure paths and keep >=80% branch coverage target for changed scope.
- Ensure public API outputs remain camelCase and documented with JSDoc when public methods are added/changed.

## Before Development

- Re-read [project-rules.mdc](.cursor/rules/project-rules.mdc) sections listed in `Rules and Standards`.
- Confirm baseline affected files in logger, HTTP client, Express error handling, and tests.
- Define reliability test matrix for prioritized endpoints (`400/401/403/404/409/422/429/500/503`, timeout/retry, malformed responses).
- Define contract-change tracking approach for `SDK Consumer Impact and Migration` section.
- Confirm documentation touchpoints (`docs/` + any consumer-facing API usage docs) for potential updates.

## Definition of Done

All items below are mandatory before execution is considered complete:

1. Build runs first and succeeds: `pnpm run build`.
2. Lint runs second and succeeds with zero warnings/errors: `pnpm run lint`.
3. Tests run third and pass: `pnpm test` (with >=80% branch coverage target for changed/new scope).
4. Validation sequence is strictly `BUILD -> LINT -> TEST` (no skipped steps).
5. File/method size limits respected for source files (<=500 lines per file where practical, methods ~20-30 lines unless justified).
6. Public API additions/changes include JSDoc and preserve camelCase contracts.
7. Security requirements preserved (no secrets in logs, masking applied, ISO-aligned logging behavior maintained).
8. Redis usage follows guard + fallback pattern (`redis.isConnected()` checks and controller fallback).
9. Error handling remains centralized and RFC 7807-compliant, with correlation IDs preserved.
10. Relevant documentation is updated for behavior/contract changes, including consumer migration guidance when applicable.
11. All plan tasks and acceptance targets are completed and evidenced.

## Priority Model

- Critical: Blocks ISO-aligned confidence claim; must be completed before sign-off.
- High: Material compliance/reliability risk; complete in this initiative.
- Medium: Important hardening and maintainability improvements; complete if capacity allows.

## 1) Baseline Assessment (What to Verify First)

- Map current logging and audit data flow from SDK entry points to log transport and error middleware.
- Inventory current fields captured for traceability (`correlationId`, `requestId`, `userId`, `application`, `environment`, request metadata).
- Confirm existing RFC 7807 behavior and structured error logging consistency.
- Validate current test coverage for API happy paths vs. reliability/error-path scenarios.

Primary files to inspect:

- [logger.service.ts](/workspace/aifabrix-miso-client/src/services/logger/logger.service.ts)
- [unified-logger.service.ts](/workspace/aifabrix-miso-client/src/services/logger/unified-logger.service.ts)
- [logger-context.ts](/workspace/aifabrix-miso-client/src/services/logger/logger-context.ts)
- [logger-context-storage.ts](/workspace/aifabrix-miso-client/src/services/logger/logger-context-storage.ts)
- [logger-context.middleware.ts](/workspace/aifabrix-miso-client/src/express/logger-context.middleware.ts)
- [error-handler.ts](/workspace/aifabrix-miso-client/src/express/error-handler.ts)
- [error-response.ts](/workspace/aifabrix-miso-client/src/express/error-response.ts)
- [internal-http-client.ts](/workspace/aifabrix-miso-client/src/utils/internal-http-client.ts)
- [request-context.ts](/workspace/aifabrix-miso-client/src/utils/request-context.ts)
- [audit-log-queue.ts](/workspace/aifabrix-miso-client/src/utils/audit-log-queue.ts)
- [config.types.ts](/workspace/aifabrix-miso-client/src/types/config.types.ts)
- [api-endpoints.integration.test.ts](/workspace/aifabrix-miso-client/tests/integration/api-endpoints.integration.test.ts)
- [zero-config.test.ts](/workspace/aifabrix-miso-client/tests/integration/zero-config.test.ts)
- [http-client.test.ts](/workspace/aifabrix-miso-client/tests/unit/http-client.test.ts)

## 2) Audit Logging Completeness (Controller + Dataplane)

Priority: Critical

Verification checklist:

- Confirm security-relevant events are logged for auth lifecycle, permission checks, role/permission refreshes, token failures, and sensitive API operations.
- Confirm audit logs include actor/action/target/outcome/time/context dimensions.
- Confirm Dataplane flows emit auditable events equivalent to Controller flows where applicable.

Fix plan:

- Add/standardize missing audit event emission points in service/API layers.
- Normalize audit event schema and required fields in shared types and logger utilities.
- Add tests that assert audit event presence and shape for key flows (success and failure).
- Assign an owner list of security-critical flows and validate 100% coverage against that list.

## 3) Centralized Structured Error Logging

Priority: Critical

Verification checklist:

- Confirm all Express route errors route through centralized middleware and produce RFC 7807 responses.
- Confirm error logs consistently include correlation and request context.
- Confirm `MisoClientError` structured payload handling is preserved end-to-end.

Fix plan:

- Enforce a single error logging contract in error middleware/utilities.
- Fill any missing structured fields in logged errors (status, type, detail, correlation, endpoint, method).
- Add regression tests for middleware/error formatter behavior across common 4xx/5xx classes.

## 4) Traceability by Application, User, Environment

Priority: Critical

Verification checklist:

- Confirm extraction + propagation of application/user/environment context into logs.
- Confirm correlation ID is propagated outbound on internal HTTP calls, not only generated inbound.
- Confirm consistent precedence/rules when context is missing or partially available.

Fix plan:

- Add outbound correlation propagation in HTTP client interceptors.
- Standardize application/user/environment enrichment in shared context builders.
- Extend tests for context propagation through async boundaries and chained calls.
- Define fallback rules for missing identity/context fields and test each rule.

## 5) Log Levels and ISO-Aligned Semantics

Priority: High

Verification checklist:

- Validate level usage (`debug`, `info`, `warn`, `error`, `audit`) by event criticality.
- Ensure security-relevant events are never logged at too-low severity.
- Ensure sensitive data masking is always applied before emission.

Fix plan:

- Define and enforce a level-to-event policy (security/auth/audit/errors/operational).
- Add tests for level assignment and masking behavior on representative events.
- Align docs/examples with enforced policy.

## 6) REST API Reliability Test Expansion (Controller + Dataplane)

Priority: High

Verification checklist:

- Identify endpoint-level gaps for 4xx/5xx handling, rate limits, timeouts, retries, malformed payloads, partial responses, and concurrency/race scenarios.
- Confirm coverage for both unit and integration layers, including failure-path observability.

Fix plan:

- Add matrix-style tests for critical endpoints and reliability scenarios.
- Add tests for token edge cases (expired/malformed/refresh failures).
- Add tests for degraded dependencies (Redis issues, controller unavailability, intermittent network).
- Add tests for 429 + `Retry-After` handling on critical endpoints.

## 7) Compliance Evidence and Exit Criteria

Deliverables:

- Gap matrix: requirement -> current state -> fix -> test evidence.
- Updated tests proving coverage for audit, traceability, and reliability concerns.
- Updated logging/audit documentation with required fields and severity rules.

Measured acceptance targets:

- Security-critical flow audit coverage: 100% of approved flow inventory logs required audit events.
- Traceability completeness: >=99% of security/error logs include `correlationId`, `application`, `environment`; >=95% include `userId` where authenticated context exists.
- Outbound correlation propagation: 100% of internal controller-bound SDK requests carry `x-correlation-id` (or approved equivalent correlation header if standardized differently).
- Structured error compliance: 100% of tested API error responses use RFC 7807 shape with correlation ID.
- Reliability matrix coverage: for prioritized endpoints, tests exist for `400/401/403/404/409/422/429/500/503` plus timeout/retry and malformed response scenarios.
- Quality gates: TypeScript compile zero errors; ESLint zero warnings/errors.

Sign-off evidence bundle:

- Gap matrix artifact linked to code changes and test cases.
- Test execution evidence for new/updated suites (unit + integration) covering audit, traceability, and reliability matrices.
- Sample structured logs and error responses demonstrating required fields and level assignment.
- Short control mapping note showing how implemented checks support ISO-aligned audit/traceability expectations.

Exit criteria (must all pass):

- All critical security/audit events are logged and tested.
- Structured error logging is centralized, correlated, and regression-tested.
- Traceability fields (application, user, environment, correlation) are consistently present per design.
- Reliability/error-path test suite covers prioritized endpoint matrix.
- TypeScript compile passes with zero errors; ESLint passes with zero warnings/errors.
- Evidence bundle is complete and reviewable for internal compliance verification.

## 8) SDK Consumer Impact and Migration (To Be Completed During Execution)

Priority: Critical (if contract/type changes are introduced)

Purpose:

- Track all potential and actual impact on applications/services that consume this SDK when interfaces, payload shapes, error contracts, headers, or behavior change.

Current status:

- Updated during execution:
  - Added outbound trace propagation from async logger context in internal HTTP requests.
  - New behavior: when available, SDK now auto-attaches `x-correlation-id` and `x-request-id` to controller-bound requests (without overwriting explicitly provided headers).
  - Added RFC 7807 compatibility parsing (`status` + `detail`) in SDK HTTP error transformation to preserve structured error context across mixed controller/Express response shapes.
  - Added ISO-aligned log level threshold policy with audit-always-on behavior.
  - Backward compatibility: compatible (additive header enrichment, no breaking API/type signature changes).
  - Consumer action required: none for current implementation; optional validation in consumer integration tests if strict outbound header assertions exist.
  - Documentation updated in `[docs/audit-and-logging.md](/workspace/aifabrix-miso-client/docs/audit-and-logging.md)` to reflect new behavior.

To fill during execution:

- Contract changes inventory:
  - Public API method signatures, request/response interfaces, and exported types.
  - Error response/exception shape changes (including RFC 7807 fields).
  - Header/trace propagation requirements (for example correlation headers).
  - Log schema changes that downstream pipelines depend on.
- Consumer impact assessment:
  - Which known SDK consumer patterns are affected.
  - Backward compatibility classification: compatible, conditionally compatible, or breaking.
  - Required consumer-side code/config/test updates.
- Migration plan:
  - Recommended migration steps per change.
  - Transitional compatibility strategy (if needed).
  - Validation checklist consumers can run after upgrading.
- Evidence:
  - Updated docs/changelog entries for consumer-facing changes.
  - Explicit list of breaking changes and mitigation guidance (if any).

### Historical Execution Progress (2026-02-27)

- Implemented outbound trace propagation in `[src/utils/internal-http-client.ts](/workspace/aifabrix-miso-client/src/utils/internal-http-client.ts)`.
- Added tests for trace header propagation and non-overwrite behavior in `[tests/unit/internal-http-client.test.ts](/workspace/aifabrix-miso-client/tests/unit/internal-http-client.test.ts)`.
- Improved rate-limit error mapping (`Too Many Requests` / `rate limit` -> `429`) in `[src/express/error-handler.ts](/workspace/aifabrix-miso-client/src/express/error-handler.ts)`.
- Added regression coverage for `429` mapping and RFC 7807 `429` URI/title in:
  - `[tests/express/error-handler.test.ts](/workspace/aifabrix-miso-client/tests/express/error-handler.test.ts)`
  - `[tests/express/error-response.test.ts](/workspace/aifabrix-miso-client/tests/express/error-response.test.ts)`
- Added RFC 7807 parsing regression tests for SDK HTTP error adapter in `[tests/unit/http-error-handler.test.ts](/workspace/aifabrix-miso-client/tests/unit/http-error-handler.test.ts)`.
- Added log-level threshold enforcement (`debug/info/warn/error`) with audit-always-on policy:
  - implementation: `[src/services/logger/log-level-policy.ts](/workspace/aifabrix-miso-client/src/services/logger/log-level-policy.ts)`, `[src/services/logger/logger.service.ts](/workspace/aifabrix-miso-client/src/services/logger/logger.service.ts)`
  - regression tests: `[tests/unit/logger.service.test.ts](/workspace/aifabrix-miso-client/tests/unit/logger.service.test.ts)`
- Improved audit completeness with normalized fallback values for empty audit action/resource fields in `[src/services/logger/logger.service.ts](/workspace/aifabrix-miso-client/src/services/logger/logger.service.ts)` and regression test in `[tests/unit/logger.service.test.ts](/workspace/aifabrix-miso-client/tests/unit/logger.service.test.ts)`.
- Expanded reliability matrix tests in central HTTP error pipeline:
  - status matrix coverage (`400/401/403/404/409/422/429/500/503`) in `[tests/unit/http-error-handler.test.ts](/workspace/aifabrix-miso-client/tests/unit/http-error-handler.test.ts)`
  - explicit request timeout behavior test in `[tests/unit/internal-http-client.test.ts](/workspace/aifabrix-miso-client/tests/unit/internal-http-client.test.ts)`
- Updated logging documentation for trace propagation, level threshold behavior, and RFC 7807 compatibility in `[docs/audit-and-logging.md](/workspace/aifabrix-miso-client/docs/audit-and-logging.md)`.
- Validation completed for this iteration:
  - `pnpm run build` passed
  - `pnpm run lint` passed (zero warnings/errors)
  - `pnpm test` passed (69 suites, 1878 tests)

### Historical Compliance Verification Summary (2026-02-27)

- Historical exit-criteria claim: satisfied for the implementation subset. The current
  Validation Report below supersedes this claim for the full measured acceptance targets.
- Evidence available:
  - source changes for traceability, audit coverage, error standardization, and level policy
  - regression tests for status matrix, timeout behavior, RFC 7807 compatibility, and audit normalization
  - full validation runs with passing build/lint/test gates

## Execution Order (Recommended)

1. Baseline + gap matrix
2. Traceability propagation fixes (high leverage)
3. Centralized error logging hardening
4. Audit event coverage completion
5. Reliability test expansion
6. Docs + final compliance verification

## Plan Validation Report

**Date**: 2026-02-27  
**Plan**: `.cursor/plans/52-iso_logging_audit_plan_fb4197fc.plan.md`  
**Status**: ✅ VALIDATED

### Plan Purpose

This plan hardens audit logging, centralized structured error handling, end-to-end traceability, and REST API reliability so the SDK can support ISO-aligned logging and traceability claims with measurable evidence.

### Applicable Rules

- ✅ [Architecture Patterns](.cursor/rules/project-rules.mdc#architecture-patterns) - logging/audit and HTTP flow changes rely on service, middleware, and token patterns.
- ✅ [Code Style](.cursor/rules/project-rules.mdc#code-style) - public API contract consistency and RFC 7807-safe error handling are required.
- ✅ [Testing Conventions](.cursor/rules/project-rules.mdc#testing-conventions) - plan requires expanded reliability/error-path tests.
- ✅ [Security Guidelines](.cursor/rules/project-rules.mdc#security-guidelines) - masking and secret-safe logging are mandatory.
- ✅ [Code Size Guidelines](.cursor/rules/project-rules.mdc#code-size-guidelines) - implementation must stay maintainable while touching broad areas.
- ✅ [Documentation](.cursor/rules/project-rules.mdc#documentation) - consumer-facing behavior changes must be documented.
- ✅ [Critical Rules](.cursor/rules/project-rules.mdc#critical-rules) - mandatory RFC 7807, correlation, Redis fallback, and secure logging constraints.

### Rule Compliance

- ✅ DoD requirements: Documented.
- ✅ Mandatory validation order: Documented (`BUILD -> LINT -> TEST`).
- ✅ Security and RFC 7807 requirements: Explicitly included.
- ✅ Testing and coverage expectations: Included.
- ✅ Consumer impact/migration placeholder + execution-time fill requirement: Included.

### Plan Updates Made

- ✅ Added `Rules and Standards` section with rule references and applicability.
- ✅ Added `Before Development` checklist.
- ✅ Added `Definition of Done` with mandatory build/lint/test sequence and quality/security requirements.
- ✅ Appended this validation report to the plan file.

### Recommendations

- Keep the acceptance targets in section `7)` as the execution tracking source of truth.
- During implementation, update section `8)` immediately when any contract-affecting change appears.
- Prefer adding tests alongside each change instead of batching all test work at the end.

## Validation Report

**Date**: 2026-12-07
**Status**: ⚠️ INCOMPLETE

### Executive Summary

All six current command gates pass, including 101 suites / 2,304 tests. The core
logging/error changes exist, but the full measured compliance targets are not
established. This report supersedes the earlier implementation-complete claim;
it validates the current working tree, including existing plan 65 changes.
The archived location is retained; no release or deployment is implied.

### Task Completion and State Synchronization

Four of eight tasks are complete; four remain in progress. Frontmatter and the
checklist below reflect current evidence rather than the historical sign-off.

- [x] baseline-gap-matrix — requirement/evidence/gap matrix below.
- [ ] traceability-propagation — propagation with context exists; unconditional coverage is missing.
- [x] error-logging-standardization — RFC 7807 parser, Express mapping and regression tests exist.
- [ ] audit-coverage — normalization exists; approved critical-flow inventory and full coverage proof are missing.
- [x] log-level-policy — thresholds, audit-always-on behavior and default context masking are implemented and tested.
- [ ] api-reliability-tests — status/timeout/concurrency cases exist; prioritized endpoint mapping is incomplete.
- [ ] compliance-verification — measured targets and scoped branch coverage remain unproven.
- [x] sdk-consumer-impact — additive headers and logging behavior documented in `docs/audit-and-logging.md`.

### File and Implementation Validation

All 21 unique repository paths referenced by the plan exist after resolving the
historical `/workspace/aifabrix-miso-client/` prefix to this checkout.

| Requirement | Implementation / test evidence | Remaining gap |
| --- | --- | --- |
| Outbound trace headers | `src/utils/internal-http-client.ts` `attachTraceHeaders`; propagation/non-overwrite cases in `tests/unit/internal-http-client.test.ts` | Helper returns without context and does not generate an ID. The stated 100% request target is not met by this helper. |
| Structured errors | `src/utils/http-error-handler.ts`, `src/express/error-handler.ts`, `src/express/error-response.ts`; matching unit/Express suites | No gap found in reviewed parsing and status mapping. |
| Audit completeness | `src/services/logger/logger.service.ts` normalizes empty action/resource; logger tests assert emitted fields | No approved Controller/Dataplane critical-flow inventory or per-flow event evidence located. Normalization alone does not prove complete coverage. |
| Log levels and masking | `src/services/logger/log-level-policy.ts`, logger masking path, threshold/audit tests | Default masking is verified structurally; explicit masking opt-outs must not be described as an unconditional guarantee. |
| Identity completeness | Logger context/builders and context-field tests | No measured 99% context / 95% authenticated-user evidence. Later plan 69 intentionally permits an empty application label for non-standard client IDs. |
| Reliability | HTTP status matrix, timeout and concurrent-request tests; bootstrap Retry-After tests | Parser tests and bootstrap retries do not prove the full prioritized Controller/Dataplane endpoint matrix, malformed responses and retry behavior. |
| Consumer documentation | `docs/audit-and-logging.md` covers headers, thresholds, audit normalization and current identity fields | Historical acceptance language needs reconciliation with current identity semantics. |

### Automated Tests and Quality Gates

Executed in the invoked command's order (superseding the older three-step DoD):

| Gate | Result | Log under `.temp/validation/` |
| --- | --- | --- |
| tests:typecheck | PASS | `00-tests-typecheck` |
| build | PASS | `01-build` |
| fmt | PASS | `02-fmt` |
| md:lint | PASS; no fix required | `03-md-lint` |
| lint | PASS; zero lint errors/warnings | `05-lint` |
| test | PASS; 101 suites, 2,304 tests | `06-test` |

The test command uses `--no-coverage`; it does not establish the required 80%
branch coverage for this scope. The test log includes
`UnhandledPromiseRejectionWarning` output despite a successful exit; this is not
a warning-free test run. No live Controller/Dataplane execution was performed.

### Rules Compliance

Reviewed code retains existing service boundaries, camelCase public fields,
Redis connectivity guards, context masking and centralized structured error
handling. Log-level policy always preserves audit entries. Core reviewed files
remain below 500 lines (logger 415, internal HTTP client 498, Express error
handler 218, HTTP error parser 160). Current managed/legacy credential policy
was not changed by this validation. Full audit completeness and unconditional
traceability cannot be certified from these checks.

### Issues and Recommendations

1. Reconcile the unconditional correlation requirement with the context-dependent
   implementation; provide no-context request coverage for the agreed contract.
2. Define the approved critical-flow and prioritized endpoint inventories, map each
   to tests, and record the requested traceability percentages and branch coverage.
3. Reconcile application-label acceptance with plan 69 and investigate the test
   rejection warnings before claiming clean compliance evidence.
4. The required formatter changed quote style in `pnpm-workspace.yaml`. Existing
   implementation work was retained; no product behavior was edited for this review.

### Final Checklist

- [x] Task statuses synchronized with current evidence.
- [x] Referenced files and relevant automated tests inspected.
- [x] Six quality gates passed in strict order.
- [ ] All measured acceptance targets and scoped branch coverage proven.
- [ ] Full implementation/compliance completion validated.
