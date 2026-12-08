import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { getCACertificates, setDefaultCACertificates } from "node:tls";
import https from "node:https";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { MisoClient } from "@aifabrix/miso-client";
import { initSecrets } from "@aifabrix/miso-client/bootstrap";

// Keep one installed client alive across committed revocation. IPC carries no tokens.
const lines = createInterface({ input: process.stdin });
const commands = lines[Symbol.asyncIterator]();
const fixture = JSON.parse((await commands.next()).value);
const observed = [];
const originalRequest = https.request;
https.request = function (options, ...args) {
  if (
    options.path ===
    new URL(fixture.controllerUrl).pathname + "/api/v1/auth/roles"
  ) {
    observed.push(options.headers?.Authorization);
  }
  return originalRequest.call(this, options, ...args);
};
// The fixture must mount its synthetic key at the production contract's fixed path.
const sourceKey = statSync(fixture.privateKeyPath);
const mountedKey = statSync("/mnt/miso-key/signing-key.pem");
assert.equal(mountedKey.dev, sourceKey.dev);
assert.equal(mountedKey.ino, sourceKey.ino);
setDefaultCACertificates([
  ...getCACertificates("default"),
  readFileSync(fixture.caPath, "utf8"),
]);
const issuer = new URL(fixture.issuerUrl);
const realmMatch = /^(.*)\/realms\/([^/]+)$/.exec(issuer.pathname);
assert.ok(realmMatch);
const config = {
  controllerUrl: fixture.controllerUrl,
  clientId: fixture.clientId,
  managedIdentity: true,
  keycloak: {
    authServerUrl: issuer.origin + realmMatch[1],
    realm: decodeURIComponent(realmMatch[2]),
    clientId: fixture.audience,
  },
};

async function getRoles(client) {
  return client.requestWithAuthStrategy("GET", "/api/v1/auth/roles", {
    methods: ["client-token"],
  });
}

function assertRoles(result) {
  assert.equal(result.data.application, fixture.application);
  assert.equal(result.data.environment, fixture.environment);
  assert.ok(result.data.roles.includes("miso-controller-app-identity"));
}

async function run() {
  const client = new MisoClient(config);
  try {
    assertRoles(await getRoles(client));
    const initial = observed.at(-1);
    assert.match(initial, /^Bearer /);
    const claims = JSON.parse(
      Buffer.from(initial.slice(7).split(".")[1], "base64url").toString(),
    );
    assert.equal(claims.iss, fixture.issuerUrl);
    assert.equal(claims.azp, fixture.clientId);
    const runtime = await initSecrets(config);
    try {
      assert.equal(runtime.context.applicationId, fixture.applicationId);
      assert.equal(runtime.context.environmentId, fixture.environmentId);
      assertRoles(await getRoles(runtime.client));
    } finally {
      await runtime.close();
    }
    // The disposable fixture realm issues 30-second tokens.
    await delay(28000);
    assertRoles(await getRoles(client));
    const renewed = observed.at(-1);
    assert.notEqual(renewed, initial);
    console.log("SDK_READY");
    assert.deepEqual(JSON.parse((await commands.next()).value), {
      revoked: true,
    });
    await assert.rejects(getRoles(client), (error) =>
      [error?.statusCode, error?.response?.status].includes(403),
    );
    assert.equal(
      observed.at(-1),
      renewed,
      "Revocation must deny the cached bearer",
    );
    console.log("SDK_REVOKED");
  } finally {
    await client.disconnect();
  }
}

try {
  await run();
} catch {
  console.error("TypeScript managed identity E2E failed.");
  process.exitCode = 1;
} finally {
  https.request = originalRequest;
  lines.close();
}
