import { execFileSync } from "node:child_process";
import {
  generateKeyPairSync,
  sign,
  verify,
  createPublicKey,
} from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:https";
import { createServer as createPlainServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { getCACertificates, setDefaultCACertificates } from "node:tls";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { decodeJwt, decodeProtectedHeader } from "jose";
import { mintLegacyBrowserToken } from "../../src/utils/legacy-browser-token";
import { createManagedReceiverClient } from "../../src/bootstrap/receiver-client";
import { initSecrets } from "../../src/bootstrap";
import { MisoClient, DataClient } from "../../src";
import { LoggerService } from "../../src/services/logger";
import type { MisoClientConfig } from "../../src/types/config.types";
import { InternalHttpClient } from "../../src/utils/internal-http-client";
import { getManagedIdentity } from "../../src/utils/managed-identity";
import { readSigningKey } from "../../src/bootstrap/managed-key-file";
import contract from "../fixtures/managed-identity/sdk-oauth-contract.json";

jest.mock("../../src/bootstrap/managed-key-file", () => {
  const actual = jest.requireActual("../../src/bootstrap/managed-key-file");
  return { ...actual, readSigningKey: jest.fn(actual.readSigningKey) };
});
const CLIENT = "fixture-workload-key";
const AUDIENCE = "miso-controller";
const segment = (v: unknown) =>
  Buffer.from(JSON.stringify(v)).toString("base64url");

describe("dual-path managed identity transport", () => {
  let directory: string;
  let origin: string;
  let server: Server;
  let client: MisoClient;
  let config: MisoClientConfig;
  let grants: URLSearchParams[];
  let requests: {
    path?: string;
    bearer?: string;
    legacy?: string;
    forwarded?: string;
  }[];
  let keycloakCalls: { path?: string; host?: string; proto?: string }[];
  let rejectNext: number;
  let grantFailure: string | undefined;
  let wrongAudience: boolean;
  let malformedGrant: boolean;
  let wrongSignature: boolean;
  let redirect: boolean;
  let legacySnapshot: boolean;
  let privateKey: string;
  const roots = getCACertificates("default");
  const issuerKey = generateKeyPairSync("rsa", { modulusLength: 2048 });

  function rotate() {
    privateKey = generateKeyPairSync("ec", { namedCurve: "P-256" })
      .privateKey.export({ type: "pkcs8", format: "pem" })
      .toString();
    writeFileSync(join(directory, "signing-key.pem"), privateKey, {
      mode: 0o600,
    });
  }
  /** Keycloak names its issuer after the host it was asked on, as the forwarded host says. */
  function issuerFor(req: IncomingMessage): string {
    const host = req.headers["x-forwarded-host"];
    return typeof host === "string"
      ? `${req.headers["x-forwarded-proto"]}://${host}/realms/miso`
      : origin + "/realms/miso";
  }
  function respond(req: IncomingMessage, res: ServerResponse) {
    res.setHeader("Content-Type", "application/json");
    if (req.url?.startsWith("/realms/"))
      keycloakCalls.push({
        path: req.url,
        host: req.headers["x-forwarded-host"] as string | undefined,
        proto: req.headers["x-forwarded-proto"] as string | undefined,
      });
    if (req.url === "/realms/miso/protocol/openid-connect/certs") {
      res.end(
        JSON.stringify({
          keys: [issuerKey.publicKey.export({ format: "jwk" })],
        }),
      );
      return;
    }
    if (req.url === "/realms/miso/protocol/openid-connect/token") {
      let body = "";
      req.on("data", (chunk) => {
        body += chunk;
      });
      req.on("end", () => {
        const form = new URLSearchParams(body);
        grants.push(form);
        const assertion = form.get("client_assertion")!;
        const [h, p, sig] = assertion.split(".");
        expect(
          verify(
            "sha256",
            Buffer.from(`${h}.${p}`),
            { key: createPublicKey(privateKey), dsaEncoding: "ieee-p1363" },
            Buffer.from(sig, "base64url"),
          ),
        ).toBe(true);
        expect(decodeJwt(assertion)).toMatchObject({
          iss: CLIENT,
          sub: CLIENT,
          aud: issuerFor(req),
        });
        expect(form.has("client_secret")).toBe(false);
        expect(form.get("client_assertion_type")).toBe(
          contract.acquisition.request.form.client_assertion_type,
        );
        if (grantFailure) {
          res.writeHead(401).end(JSON.stringify({ error: grantFailure }));
          return;
        }
        if (malformedGrant) {
          res.end(JSON.stringify({ access_token: "sensitive-reply" }));
          return;
        }
        const payload = {
          iss: issuerFor(req),
          sub: "service-sub",
          typ: "Bearer",
          azp: CLIENT,
          aud: wrongAudience ? "foreign" : [AUDIENCE, "dataplane"],
          exp: Math.floor(Date.now() / 1000) + 60,
          tenantId: "untrusted-tenant",
          jti: grants.length,
        };
        const input = `${segment({ alg: "RS256" })}.${segment(payload)}`;
        const signature = sign(
          "RSA-SHA256",
          Buffer.from(input),
          issuerKey.privateKey,
        );
        if (wrongSignature) signature[0] ^= 1;
        res.end(
          JSON.stringify({
            access_token: `${input}.${signature.toString("base64url")}`,
            token_type: "Bearer",
            expires_in: 60,
          }),
        );
      });
      return;
    }
    if (req.url === "/miso/api/v1/auth/token") {
      expect(req.headers["x-client-id"]).toBe("fixture-workload");
      expect(req.headers["x-client-secret"]).toBe("unused-legacy-secret");
      expect(req.headers.authorization).toBeUndefined();
      res.end(JSON.stringify({ data: { token: "legacy-browser-token" } }));
      return;
    }
    requests.push({
      path: req.url,
      bearer: req.headers.authorization,
      legacy: req.headers["x-client-token"] as string,
      forwarded: req.headers["x-forwarded-host"] as string | undefined,
    });
    if (redirect) {
      res.writeHead(307, { Location: origin + "/foreign" }).end();
      return;
    }
    if (rejectNext) {
      rejectNext--;
      res.writeHead(401).end(JSON.stringify({ code: "rejected" }));
      return;
    }
    if (req.url === "/miso/api/v1/auth/bootstrap") {
      const now = Date.now();
      res.end(
        JSON.stringify({
          success: true,
          data: {
            protocolVersion: 1,
            context: {
              installationId: "i",
              applicationId: "a",
              environmentId: "e",
            },
            issuedAt: new Date(now).toISOString(),
            configuration: { DATABASE_URL: "fixture" },
            refreshAfter: new Date(now + 120000).toISOString(),
            expiresAt: new Date(now + 900000).toISOString(),
            ...(legacySnapshot ? { clientToken: "legacy" } : {}),
          },
        }),
      );
    } else
      res.end(
        JSON.stringify({ success: true, timestamp: new Date().toISOString() }),
      );
  }
  beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(), "miso-signed-assertion-"));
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
        join(directory, "server.pem"),
        "-keyout",
        join(directory, "server.key"),
      ],
      { stdio: "ignore" },
    );
    const cert = readFileSync(join(directory, "server.pem"));
    setDefaultCACertificates([...roots, cert.toString()]);
    server = createServer(
      { cert, key: readFileSync(join(directory, "server.key")) },
      respond,
    );
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    origin = `https://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  beforeEach(() => {
    rotate();
    grants = [];
    requests = [];
    keycloakCalls = [];
    rejectNext = 0;
    grantFailure = undefined;
    wrongAudience = false;
    malformedGrant = false;
    wrongSignature = false;
    redirect = false;
    legacySnapshot = false;
    jest
      .mocked(readSigningKey)
      .mockImplementation(() =>
        jest
          .requireActual("../../src/bootstrap/managed-key-file")
          .readSigningKey(join(directory, "signing-key.pem")),
      );
    jest.spyOn(LoggerService.prototype, "audit").mockResolvedValue();
    config = {
      controllerUrl: origin + "/miso",
      clientId: CLIENT,
      managedIdentity: true,
      clientSecret: "unused-legacy-secret",
      clientToken: "unused-legacy-token",
      keycloak: { authServerUrl: origin, realm: "miso", clientId: AUDIENCE },
    };
    client = new MisoClient(config);
  });
  afterEach(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
    await client.disconnect();
    jest.restoreAllMocks();
  });
  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    setDefaultCACertificates(roots);
    rmSync(directory, { recursive: true, force: true });
  });
  const workload = () =>
    client.requestWithAuthStrategy("GET", "/api/v1/auth/roles", {
      methods: ["client-token"],
    });

  it("coalesces signed grants and sends only the managed bearer, with no cnf or client certificate", async () => {
    await Promise.all([workload(), workload(), workload()]);
    expect(grants).toHaveLength(1);
    expect(grants[0].get("grant_type")).toBe("client_credentials");
    expect(grants[0].get("client_id")).toBe(CLIENT);
    expect(requests).toHaveLength(3);
    for (const req of requests) {
      expect(req.bearer).toMatch(/^Bearer /);
      expect(req.legacy).toBeUndefined();
    }
    expect(new Set(requests.map((r) => r.bearer)).size).toBe(1);
    expect(decodeJwt(requests[0].bearer!.slice(7)).cnf).toBeUndefined();
  });
  it("picks up a rotated key on renewal and retries a replayable 401 once", async () => {
    await workload();
    const oldKid = decodeProtectedHeader(
      grants[0].get("client_assertion")!,
    ).kid;
    rotate();
    rejectNext = 1;
    await workload();
    expect(grants).toHaveLength(2);
    expect(requests).toHaveLength(3);
    expect(
      decodeProtectedHeader(grants[1].get("client_assertion")!).kid,
    ).not.toBe(oldKid);
    rejectNext = 2;
    await expect(workload()).rejects.toThrow();
    expect(grants).toHaveLength(3);
    expect(requests).toHaveLength(5);
  });
  it("does not replay POST and renews after a rejected token", async () => {
    rejectNext = 1;
    await expect(
      client.requestWithAuthStrategy(
        "POST",
        "/api/logs",
        { methods: ["client-token"] },
        { a: 1 },
      ),
    ).rejects.toThrow();
    expect(grants).toHaveLength(1);
    expect(requests).toHaveLength(1);
    await workload();
    expect(grants).toHaveLength(2);
  });
  it("renews at the expiry margin with one coalesced request", async () => {
    await workload();
    const now = Date.now();
    jest.spyOn(Date, "now").mockReturnValue(now + 56000);
    await Promise.all([workload(), workload()]);
    expect(grants).toHaveLength(2);
  });
  it.each(["invalid_client", "access_denied"])(
    "fails %s without legacy fallback",
    async (error) => {
      grantFailure = error;
      await expect(workload()).rejects.toThrow("managed_identity_grant_failed");
      expect(grants).toHaveLength(error === "invalid_client" ? 2 : 1);
      if (grants.length === 2)
        expect(decodeJwt(grants[0].get("client_assertion")!).jti).not.toBe(
          decodeJwt(grants[1].get("client_assertion")!).jti,
        );
      expect(requests).toHaveLength(0);
    },
  );
  it("rejects malformed or wrong-audience grant replies without exposing them", async () => {
    malformedGrant = true;
    await expect(workload()).rejects.toThrow("managed_identity_grant_failed");
    malformedGrant = false;
    wrongAudience = true;
    await expect(workload()).rejects.toThrow("managed_identity_grant_failed");
    expect(requests).toHaveLength(0);
  });
  it("refuses a grant with an invalid issuer signature and never caches it", async () => {
    wrongSignature = true;
    await expect(workload()).rejects.toThrow("managed_identity_grant_failed");
    expect(requests).toHaveLength(0);
    wrongSignature = false;
    await workload();
    expect(grants).toHaveLength(2);
  });
  it("preserves user and anonymous authority, including on user denial", async () => {
    await client.requestWithAuthStrategy("GET", "/api/user", {
      methods: ["bearer", "client-token"],
      bearerToken: "user",
    });
    await client.requestWithAuthStrategy("GET", "/api/public", { methods: [] });
    await new InternalHttpClient(config).authenticatedRequest(
      "GET",
      "/api/user",
      "user",
      undefined,
      undefined,
      { methods: ["client-token"] },
    );
    rejectNext = 1;
    await expect(
      client.requestWithAuthStrategy("GET", "/api/user", {
        methods: ["bearer", "client-token"],
        bearerToken: "user",
      }),
    ).rejects.toThrow();
    expect(grants).toHaveLength(0);
    expect(requests.map((r) => r.bearer)).toEqual([
      "Bearer user",
      undefined,
      "Bearer user",
      "Bearer user",
    ]);
  });
  it("refuses legacy endpoints and foreign paths in managed mode", async () => {
    for (const path of [
      "/api/v1/auth/token",
      "/api/v1/auth/validate-client-token",
      origin + "/foreign",
      "/../foreign",
      "/%2e%2e/foreign",
    ])
      await expect(
        client.requestWithAuthStrategy("GET", path, {
          methods: ["client-token"],
        }),
      ).rejects.toThrow();
    await expect(client.getEnvironmentToken()).resolves.toBe("");
    expect(grants).toHaveLength(0);
    redirect = true;
    await expect(workload()).rejects.toThrow();
    expect(requests.map((r) => r.path)).toEqual(["/miso/api/v1/auth/roles"]);
  });
  it("keeps external requests credential-free", async () => {
    let headers: IncomingMessage["headers"] | undefined;
    const external = createPlainServer((req, res) => {
      headers = req.headers;
      res.end("{}");
    });
    await new Promise<void>((resolve) =>
      external.listen(0, "127.0.0.1", resolve),
    );
    try {
      await new InternalHttpClient(config).get(
        `http://127.0.0.1:${(external.address() as AddressInfo).port}/`,
        { headers: { "x-client-token": "copied" } },
      );
      expect(headers?.authorization).toBeUndefined();
      expect(headers?.["x-client-token"]).toBeUndefined();
      expect(grants).toHaveLength(0);
    } finally {
      await new Promise<void>((resolve) => external.close(() => resolve()));
    }
  });
  it("initializes a configuration-only managed snapshot and refuses token fields", async () => {
    const runtime = await initSecrets(config);
    expect(runtime.secrets.require("DATABASE_URL")).toBe("fixture");
    await runtime.client.requestWithAuthStrategy("GET", "/api/roles", {
      methods: ["client-token"],
    });
    expect(grants).toHaveLength(1);
    await runtime.close();
    legacySnapshot = true;
    await expect(initSecrets({ ...config })).rejects.toThrow("protocol-error");
  });
  it("fails startup when the signing key is missing, never using the stored secret", async () => {
    rmSync(join(directory, "signing-key.pem"));
    await expect(client.initialize()).rejects.toThrow("signing_key_missing");
    expect(client.isInitialized()).toBe(false);
    expect(grants).toHaveLength(0);
  });
  it("rejects old certificate options and browser managed configuration", () => {
    expect(
      () =>
        new MisoClient({
          ...config,
          managedIdentityOptions: { certificatePath: "never-read" } as never,
        }),
    ).toThrow("managed_identity_option_removed");
    expect(
      () => new DataClient({ baseUrl: origin, misoConfig: config as never }),
    ).toThrow();
    expect(() => new MisoClient({ ...config, keycloak: undefined })).toThrow(
      "managed_identity_configuration",
    );
  });
  it("preserves the legacy path unless explicitly selected", async () => {
    for (const mode of [undefined, false]) {
      const legacy = {
        ...config,
        managedIdentity: mode,
        clientToken: "legacy-token",
        clientTokenExpiresAt: new Date(Date.now() + 300000),
      };
      expect(getManagedIdentity(legacy)).toBeUndefined();
      await new InternalHttpClient(legacy).get("/api/roles");
    }
    expect(grants).toHaveLength(0);
    expect(requests.map((r) => r.legacy)).toEqual([
      "legacy-token",
      "legacy-token",
    ]);
  });
  it("keeps the explicit transition browser mint separate from the managed cache", async () => {
    const warn = jest
      .spyOn(console, "warn")
      .mockImplementation(() => undefined);
    expect(await mintLegacyBrowserToken(config)).toBe("legacy-browser-token");
    expect(grants).toHaveLength(0);
    await workload();
    expect(grants).toHaveLength(1);
    expect(warn.mock.calls.flat().join(" ")).not.toContain(
      "unused-legacy-secret",
    );
    expect(requests[0].legacy).toBeUndefined();
    await expect(client.getEnvironmentToken()).resolves.toBe("");
  });
  it("scopes outbound managed calls to an explicitly configured receiver", async () => {
    const receiver = createManagedReceiverClient(config, {
      url: origin + "/dataplane",
      applicationKey: "dataplane",
    });
    await receiver.get("/sync");
    expect(requests[0].path).toBe("/dataplane/sync");
    expect(requests[0].legacy).toBeUndefined();
    await expect(receiver.get(origin + "/other/sync")).rejects.toThrow();
    getManagedIdentity(receiver.config)?.close();
  });

  describe("Keycloak reached on its internal address, named by its public host", () => {
    const PUBLIC = "https://public.example.test";

    async function usePublicIssuer(): Promise<void> {
      await client.disconnect();
      config = {
        ...config,
        keycloak: { ...config.keycloak!, authServerPublicUrl: PUBLIC },
      };
      client = new MisoClient(config);
    }

    it("the grant and keys name the public host but go internal", async () => {
      await usePublicIssuer();
      await workload();
      expect(keycloakCalls.map((call) => call.path)).toEqual([
        "/realms/miso/protocol/openid-connect/token",
        "/realms/miso/protocol/openid-connect/certs",
      ]);
      for (const call of keycloakCalls) {
        expect(call.host).toBe("public.example.test");
        expect(call.proto).toBe("https");
      }
      expect(decodeJwt(requests[0].bearer!.slice(7)).iss).toBe(
        PUBLIC + "/realms/miso",
      );
    });

    it("controller calls never carry forwarded headers", async () => {
      await usePublicIssuer();
      await workload();
      expect(requests.length).toBeGreaterThan(0);
      for (const req of requests) expect(req.forwarded).toBeUndefined();
    });

    it("one host sends no forwarded headers", async () => {
      await workload();
      expect(keycloakCalls.length).toBeGreaterThan(0);
      for (const call of keycloakCalls) {
        expect(call.host).toBeUndefined();
        expect(call.proto).toBeUndefined();
      }
    });
  });

  describe("a receiver reached on its internal address", () => {
    it("connects to the internal address and pins every request to it", async () => {
      const receiver = createManagedReceiverClient(config, {
        url: "https://dataplane.example.test",
        connectUrl: origin + "/dataplane",
        applicationKey: "dataplane",
      });
      await receiver.get("/sync");
      expect(requests[0].path).toBe("/dataplane/sync");
      expect(requests[0].bearer).toMatch(/^Bearer /);
      await expect(receiver.get(origin + "/other/sync")).rejects.toThrow();
      getManagedIdentity(receiver.config)?.close();
    });

    it.each([
      [
        "an http connect address",
        "https://dataplane.example.test",
        "http://dataplane:3611",
      ],
      [
        "an http registered address",
        "http://dataplane.example.test",
        "https://dataplane.internal.test",
      ],
      [
        "a connect address with user info",
        "https://dataplane.example.test",
        "https://u:p@dataplane.internal.test",
      ],
    ])(
      "refuses %s, so the Bearer never travels in clear text",
      (_case, url, connectUrl) => {
        expect(() =>
          createManagedReceiverClient(config, {
            url,
            connectUrl,
            applicationKey: "dataplane",
          }),
        ).toThrow();
      },
    );
  });

  describe("caller-supplied signer (managedIdentityOptions.sign)", () => {
    /** Signs the way the SDK does, with the test key, so the token endpoint fake verifies it. */
    const callerSigner = jest.fn(async (clientId: string, audience: string) => {
      const iat = Math.floor(Date.now() / 1000);
      const input = `${segment({ alg: "ES256", kid: "caller-kid", typ: "JWT" })}.${segment(
        {
          iss: clientId,
          sub: clientId,
          aud: audience,
          iat,
          exp: iat + 60,
          jti: `caller-${Math.random()}`,
        },
      )}`;
      const signature = sign("sha256", Buffer.from(input), {
        key: privateKey,
        dsaEncoding: "ieee-p1363",
      });
      return `${input}.${signature.toString("base64url")}`;
    });
    const withSigner = (signer: unknown): MisoClientConfig => ({
      ...config,
      managedIdentityOptions: { sign: signer } as never,
    });
    beforeEach(() => {
      callerSigner.mockClear();
      // Count key file reads from this test only.
      jest.mocked(readSigningKey).mockClear();
    });

    it("signs grants with the caller's signer and reads no key file", async () => {
      const signed = new MisoClient(withSigner(callerSigner));
      await signed.requestWithAuthStrategy("GET", "/api/v1/auth/roles", {
        methods: ["client-token"],
      });
      expect(callerSigner).toHaveBeenCalledWith(
        CLIENT,
        origin + "/realms/miso",
      );
      expect(readSigningKey).not.toHaveBeenCalled();
      expect(grants).toHaveLength(1);
      expect(requests[0].bearer).toMatch(/^Bearer /);
      expect(requests[0].legacy).toBeUndefined();
      await signed.disconnect();
    });

    it("signs a receiver client's grants with the caller's signer", async () => {
      const receiver = createManagedReceiverClient(withSigner(callerSigner), {
        url: origin + "/dataplane",
        applicationKey: "dataplane",
      });
      await receiver.get("/sync");
      expect(callerSigner).toHaveBeenCalledWith(
        CLIENT,
        origin + "/realms/miso",
      );
      expect(readSigningKey).not.toHaveBeenCalled();
      expect(requests[0].path).toBe("/dataplane/sync");
      expect(requests[0].bearer).toMatch(/^Bearer /);
      getManagedIdentity(receiver.config)?.close();
    });

    it.each([
      [
        "throws",
        async () => {
          throw new Error("sensitive signer detail");
        },
      ],
      ["returns nothing", async () => ""],
      ["returns a non-string", async () => ({ assertion: "x" })],
      ["returns more than 64 KiB", async () => "a".repeat(65537)],
    ])(
      "fails closed with a fixed code when the signer %s",
      async (_label, signer) => {
        const signed = new MisoClient(withSigner(signer));
        const call = signed.requestWithAuthStrategy(
          "GET",
          "/api/v1/auth/roles",
          {
            methods: ["client-token"],
          },
        );
        await expect(call).rejects.toThrow("signing_key_unavailable");
        await expect(call).rejects.not.toThrow("sensitive signer detail");
        expect(grants).toHaveLength(0);
        expect(readSigningKey).not.toHaveBeenCalled();
        await signed.disconnect();
      },
    );

    /** A validly signed grant of exactly `length` characters, padded in one claim. */
    const paddedSigner =
      (length: number) => async (clientId: string, audience: string) => {
        const iat = Math.floor(Date.now() / 1000);
        for (let kid = 0; kid < 4; kid += 1)
          for (let pad = length - 400; pad < length; pad += 1) {
            const input = `${segment({ alg: "ES256", kid: "k".repeat(kid + 1), typ: "JWT" })}.${segment(
              {
                iss: clientId,
                sub: clientId,
                aud: audience,
                iat,
                exp: iat + 60,
                jti: "j",
                pad: "x".repeat(Math.floor(pad * 0.75)),
              },
            )}`;
            const signature = sign("sha256", Buffer.from(input), {
              key: privateKey,
              dsaEncoding: "ieee-p1363",
            }).toString("base64url");
            const jwt = `${input}.${signature}`;
            if (jwt.length === length) return jwt;
            if (jwt.length > length) break;
          }
        throw new Error("no padding gives that length");
      };

    it("sends a signer result of exactly 64 KiB as the grant", async () => {
      const signed = new MisoClient(withSigner(paddedSigner(65536)));
      await signed.requestWithAuthStrategy("GET", "/api/v1/auth/roles", {
        methods: ["client-token"],
      });
      expect(grants).toHaveLength(1);
      expect(grants[0].get("client_assertion")).toHaveLength(65536);
      await signed.disconnect();
    });

    it("refuses a signer that is not a function, or one given with a key id", () => {
      expect(() => new MisoClient(withSigner("not-a-function"))).toThrow(
        "signing_key_invalid",
      );
      expect(
        () =>
          new MisoClient({
            ...config,
            managedIdentityOptions: {
              sign: callerSigner,
              keyId: "kid",
            } as never,
          }),
      ).toThrow("signing_key_invalid");
    });
  });
});
