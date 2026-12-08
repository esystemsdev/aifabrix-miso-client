import assert from "node:assert/strict";
import { test } from "node:test";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { generateKeyPairSync } from "node:crypto";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const exec = promisify(execFile);
const worker = fileURLToPath(
  new URL("./key-encryption-workload.mjs", import.meta.url),
);

for (const mode of ["valid", "missing", "invalid"]) {
  test(
    `key-only encryption over HTTPS: ${mode} signing key`,
    { timeout: 30000 },
    async () => {
      const directory = await mkdtemp(join(tmpdir(), "miso-key-e2e-"));
      try {
        const keyPath = join(directory, "signing-key.pem");
        const key = generateKeyPairSync("ec", { namedCurve: "P-256" });
        await writeFile(
          keyPath,
          mode === "invalid"
            ? "invalid-key"
            : key.privateKey.export({ type: "pkcs8", format: "pem" }),
          { mode: 0o600 },
        );
        const env = { ...process.env };
        for (const name of Object.keys(env)) {
          if (
            /^(MISO_|KEYCLOAK_)/.test(name) ||
            [
              "NODE_OPTIONS",
              "NODE_PATH",
              "NODE_TLS_REJECT_UNAUTHORIZED",
              "NODE_EXTRA_CA_CERTS",
            ].includes(name)
          )
            delete env[name];
        }
        const args = [
          "--die-with-parent",
          "--ro-bind",
          "/",
          "/",
          "--dev",
          "/dev",
          "--tmpfs",
          "/tmp",
          "--tmpfs",
          "/mnt",
          "--dir",
          "/mnt/miso-key",
        ];
        if (mode !== "missing")
          args.push("--ro-bind", keyPath, "/mnt/miso-key/signing-key.pem");
        args.push("--", process.execPath, worker, mode);
        // Do not surface child output on failure: assertions may contain synthetic key material.
        let passed = false;
        try {
          const result = await exec("bwrap", args, {
            env,
            timeout: 25000,
            maxBuffer: 65536,
          });
          passed = result.stdout.trim() === `PASS key-encryption ${mode}`;
        } catch {
          /* Report only the safe scenario name. */
        }
        assert.ok(
          passed,
          `Key encryption scenario failed: ${mode}; requires Linux bwrap and openssl`,
        );
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    },
  );
}
