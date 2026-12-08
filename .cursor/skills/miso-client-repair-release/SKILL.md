---
name: miso-client-repair-release
description: >-
  Prepare local TypeScript Miso Client release metadata and check the package before a
  release. Use for /repair-release or a changelog and version repair.
---

# Miso Client repair release

## Inputs

- Target release version or intended change level, and the scoped release diff.

Follow [repair-release](../../commands/repair-release.md). Compare package metadata, registry
state and changelog before selecting the version. Demo package versions are independent.
Reuse already prepared release metadata if it matches the intended release.
