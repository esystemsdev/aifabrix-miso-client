---
name: miso-client-push-release-branch
description: >-
  Prepare a TypeScript Miso Client release branch, run release checks and open its review PR
  when authorized. Use for /push-release-branch.
---

# Miso Client push release branch

## Inputs

- Source branch, intended version and scoped changes.
- User authorization for the release actions and optional silent mode.

Follow [push-release-branch](../../commands/push-release-branch.md), including the exact target
ref and validation for the release commit. Respect earlier authorization and restrictions
on git writes. Publication and tagging belong to the separate
[GitHub publication workflow](../../commands/push-github.md).
