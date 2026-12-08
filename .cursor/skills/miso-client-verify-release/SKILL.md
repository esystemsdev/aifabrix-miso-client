---
name: miso-client-verify-release
description: >-
  Verify a TypeScript Miso Client npm publication against its intended version and GitHub
  release. Use when checking whether a release shipped.
---

# Miso Client verify release

## Inputs

- Expected npm version, GitHub release tag or publication run.

Read [the publication workflow](../../commands/push-github.md) to identify the expected tag
and publish job. Use `npm view @aifabrix/miso-client@<version> version dist.integrity --json`
with the intended registry, and inspect the associated GitHub release and publish run.
Match the published version to the intended tag and commit when available. Distinguish an
unpublished version from registry or authentication errors. This verification is read-only.
