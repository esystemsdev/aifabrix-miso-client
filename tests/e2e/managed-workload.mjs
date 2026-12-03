import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
const config = {
  controllerUrl: fixture.controllerUrl,
  clientId: fixture.clientId,
  managedIdentity: true,
  managedIdentityOptions: {
    issuerUrl: fixture.issuerUrl,
    audience: fixture.audience,
    certificatePath: fixture.certificatePath,
    privateKeyPath: fixture.privateKeyPath,
    caPath: fixture.caPath,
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

async function assertPeerDenials(bearer) {
  for (const wrong of [false, true]) {
    const status = await new Promise((resolve, reject) => {
      const request = https.get(
        fixture.controllerUrl + "/api/v1/auth/roles",
        {
          ca: readFileSync(fixture.caPath),
          ...(wrong && {
            cert: readFileSync(fixture.otherCertificatePath),
            key: readFileSync(fixture.otherPrivateKeyPath),
          }),
          agent: false,
          headers: { Authorization: bearer },
        },
        (response) => {
          response.resume();
          response.once("end", () => resolve(response.statusCode));
        },
      );
      request.once("error", reject);
      request.setTimeout(8000, () =>
        request.destroy(new Error("Peer check timed out")),
      );
    });
    assert.equal(status, 401);
  }
}

async function run() {
  const client = new MisoClient(config);
  try {
    assertRoles(await getRoles(client));
    const initial = observed.at(-1);
    assert.match(initial, /^Bearer /);
    await assertPeerDenials(initial);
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
