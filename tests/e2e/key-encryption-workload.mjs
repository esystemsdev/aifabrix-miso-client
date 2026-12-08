// Isolated child: real SDK, fixed production key path, trusted TLS and signed JWTs.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { generateKeyPairSync, createPublicKey, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:https";
import { getCACertificates, setDefaultCACertificates } from "node:tls";
import { inspect } from "node:util";
import { SignJWT, jwtVerify, calculateJwkThumbprint } from "jose";
import { MisoClient } from "../../dist/index.js";
import { initSecrets } from "../../dist/bootstrap/index.js";

const mode = process.argv[2];
const directory = mkdtempSync(join(tmpdir(), "miso-key-https-"));
const clients = [];
let runtime;
let server;
const output = [];
let auditEvents = 0;
let debugEvents = 0;
const savedConsole = { ...console };
for (const name of ["log", "warn", "error", "info", "debug"])
  console[name] = (...args) => output.push(inspect(args));
const clientId = "fixture-key-owner";
const audience = "miso-controller";
const encryptionKey = "fixture-encryption-key";
const plaintext = "throwaway-" + randomUUID();
const wrongKey = "wrong-encryption-key";
const secrets = [encryptionKey, plaintext, wrongKey];
const requests = [];
const grants = [];
const failures = [];
const values = new Map();
let denyGrant = false;
let revoke = false;
let origin;
let publicKey;
let thumbprint;
const issuerKey = generateKeyPairSync("rsa", { modulusLength: 2048 });
const config = () => ({
  controllerUrl: origin + "/miso",
  clientId,
  managedIdentity: true,
  keycloak: { authServerUrl: origin, realm: "miso", clientId: audience },
  encryptionKey,
  cache: { encryptionCacheTTL: 0 },
  logLevel: "debug",
  emitEvents: true,
});

async function handle(req, res) {
  const send = (status, data) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(data));
  };
  assert.equal(req.headers["x-client-id"], undefined);
  assert.equal(req.headers["x-client-secret"], undefined);
  assert.equal(req.headers["x-client-token"], undefined);
  let body = "";
  for await (const chunk of req) body += chunk;
  requests.push(req.url);
  if (req.url === "/realms/miso/protocol/openid-connect/certs")
    return send(200, { keys: [issuerKey.publicKey.export({ format: "jwk" })] });
  if (req.url === "/realms/miso/protocol/openid-connect/token") {
    assert.equal(req.method, "POST");
    assert.equal(req.headers.authorization, undefined);
    const form = new URLSearchParams(body);
    assert.deepEqual([...form.keys()].sort(), [
      "client_assertion",
      "client_assertion_type",
      "client_id",
      "grant_type",
    ]);
    assert.equal(form.get("client_id"), clientId);
    assert.equal(form.get("grant_type"), "client_credentials");
    assert.equal(
      form.get("client_assertion_type"),
      "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
    );
    const assertion = form.get("client_assertion");
    secrets.push(assertion);
    const verified = await jwtVerify(assertion, publicKey, {
      algorithms: ["ES256"],
      issuer: clientId,
      subject: clientId,
      audience: origin + "/realms/miso",
    });
    assert.equal(verified.protectedHeader.kid, thumbprint);
    assert.ok(verified.payload.exp - verified.payload.iat <= 60);
    assert.ok(!grants.includes(verified.payload.jti));
    grants.push(verified.payload.jti);
    if (denyGrant) return send(401, { error: "invalid_client" });
    const token = await new SignJWT({ azp: clientId, typ: "Bearer" })
      .setProtectedHeader({ alg: "RS256" })
      .setIssuer(origin + "/realms/miso")
      .setAudience(audience)
      .setSubject("service-account")
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(issuerKey.privateKey);
    secrets.push(token);
    return send(200, {
      access_token: token,
      token_type: "Bearer",
      expires_in: 300,
    });
  }
  assert.match(req.headers.authorization || "", /^Bearer /);
  await jwtVerify(req.headers.authorization.slice(7), issuerKey.publicKey, {
    issuer: origin + "/realms/miso",
    audience,
    algorithms: ["RS256"],
  });
  if (revoke)
    return send(403, {
      code: "application_revoked",
      detail: "Application revoked",
    });
  if (req.url === "/miso/api/v1/auth/bootstrap") {
    const now = Date.now();
    return send(200, {
      success: true,
      data: {
        protocolVersion: 1,
        context: {
          installationId: "i",
          applicationId: "a",
          environmentId: "e",
        },
        configuration: { FEATURE: "enabled" },
        issuedAt: new Date(now).toISOString(),
        refreshAfter: new Date(now + 120000).toISOString(),
        expiresAt: new Date(now + 900000).toISOString(),
      },
    });
  }
  assert.equal(req.method, "POST");
  const data = JSON.parse(body);
  if (data.encryptionKey !== encryptionKey)
    return send(401, {
      type: "about:blank",
      title: "Denied",
      status: 401,
      code: "encryption_key_invalid",
      detail: `Rejected ${data.encryptionKey} ${data.plaintext}`,
      correlationId: "fixture-denial",
    });
  if (req.url.endsWith("/encrypt")) {
    const value = "enc://fixture-" + randomUUID();
    values.set(value, data.plaintext);
    secrets.push(value);
    return send(200, { value, storage: "local" });
  }
  assert.ok(req.url.endsWith("/decrypt"));
  assert.ok(values.has(data.value));
  return send(200, { plaintext: values.get(data.value) });
}
function client(overrides = {}) {
  const instance = new MisoClient({ ...config(), ...overrides });
  instance.log.on("log", (entry) => {
    if (entry.level === "audit") auditEvents++;
    if (entry.level === "debug") debugEvents++;
    output.push(JSON.stringify(entry));
  });
  clients.push(instance);
  return instance;
}
async function roundtrip(instance) {
  const encrypted = await instance.encryption.encrypt(plaintext, "key-e2e");
  assert.equal(
    await instance.encryption.decrypt(encrypted.value, "key-e2e"),
    plaintext,
  );
}
let stage = "tls";
async function run() {
  execFileSync(
    "openssl",
    [
      "req",
      "-new",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-x509",
      "-days",
      "1",
      "-subj",
      "/CN=localhost",
      "-addext",
      "subjectAltName=IP:127.0.0.1",
      "-out",
      join(directory, "tls.pem"),
      "-keyout",
      join(directory, "tls.key"),
    ],
    { stdio: "ignore" },
  );
  stage = "trust";
  const cert = readFileSync(join(directory, "tls.pem"));
  setDefaultCACertificates([...getCACertificates("default"), cert.toString()]);
  if (mode === "valid") {
    const pem = readFileSync("/mnt/miso-key/signing-key.pem", "utf8");
    secrets.push(pem);
    publicKey = createPublicKey(pem);
    thumbprint = await calculateJwkThumbprint(
      publicKey.export({ format: "jwk" }),
    );
  }
  server = createServer(
    { cert, key: readFileSync(join(directory, "tls.key")) },
    (req, res) => {
      handle(req, res).catch(() => {
        failures.push("fixture-contract");
        res.writeHead(500).end();
      });
    },
  );
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `https://127.0.0.1:${server.address().port}`;
  stage = "request";
  if (mode !== "valid") {
    await assert.rejects(
      roundtrip(client()),
      (error) => error.code === `signing_key_${mode}`,
    );
    assert.equal(requests.length, 0);
    return;
  }
  stage = "roundtrip";
  const direct = client();
  await roundtrip(direct);
  assert.equal(
    grants.length,
    1,
    "reuse application bearer across encryption calls",
  );
  stage = "bootstrap";
  runtime = await initSecrets(config());
  assert.equal(runtime.context.applicationId, "a");
  await roundtrip(runtime.client);
  stage = "wrong-key";
  const before = requests.length;
  await assert.rejects(
    roundtrip(client({ encryptionKey: wrongKey })),
    (error) =>
      error.statusCode === 401 &&
      error.errorBody?.code === "encryption_key_invalid" &&
      error.errorBody?.correlationId === "fixture-denial",
  );
  assert.equal(
    requests.slice(before).filter((path) => path.endsWith("/encrypt")).length,
    1,
    "denied POST is never replayed",
  );
  await roundtrip(direct);
  stage = "revocation";
  revoke = true;
  await assert.rejects(roundtrip(direct), (error) => error.statusCode === 403);
  revoke = false;
  stage = "grant-denial";
  denyGrant = true;
  const resourceCount = requests.filter((path) =>
    path.startsWith("/miso/"),
  ).length;
  const grantCount = grants.length;
  await assert.rejects(
    roundtrip(client()),
    (error) => error.message === "managed_identity_grant_failed",
  );
  assert.equal(
    grants.length - grantCount,
    2,
    "one bounded fresh-assertion retry",
  );
  assert.equal(
    requests.filter((path) => path.startsWith("/miso/")).length,
    resourceCount,
  );
  assert.equal(
    requests.some((path) => path === "/miso/api/v1/auth/token"),
    false,
  );
  assert.deepEqual(failures, []);
}
let passed = false;
try {
  await run();
  passed = true;
} catch {
  /* Never print raw errors, tokens, or signing material. */
} finally {
  await runtime?.close();
  for (const instance of clients) await instance.disconnect();
  if (server) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
  rmSync(directory, { recursive: true, force: true });
  for (const value of secrets)
    if (output.some((line) => line.includes(value))) passed = false;
  if (mode === "valid" && (!auditEvents || !debugEvents)) passed = false;
  Object.assign(console, savedConsole);
}
if (passed) console.log(`PASS key-encryption ${mode}`);
else {
  console.error(`FAIL key-encryption ${mode} ${stage}`);
  process.exitCode = 1;
}
