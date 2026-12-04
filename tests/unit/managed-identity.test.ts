import { execFileSync } from "node:child_process";
import {
  createHash,
  generateKeyPairSync,
  sign,
  verify,
  X509Certificate,
} from "node:crypto";
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer as createPlainServer } from "node:http";
import { createServer, Server } from "node:https";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TLSSocket } from "node:tls";
import { initSecrets } from "../../src/bootstrap";
import { MisoClient, DataClient } from "../../src";
import contract from "../fixtures/managed-identity/sdk-oauth-contract.json";
import { LoggerService } from "../../src/services/logger";
import type { MisoClientConfig } from "../../src/types/config.types";
import { AuthTokenApi } from "../../src/api/auth-token.api";
import type { HttpClient } from "../../src/utils/http-client";
import { InternalHttpClient } from "../../src/utils/internal-http-client";
import { extractRequestMetadata } from "../../src/utils/http-client-metadata";
import { getManagedIdentity } from "../../src/utils/managed-identity";
import type { AxiosResponse, InternalAxiosRequestConfig } from "axios";

const CLIENT = contract.cacheScope.clientId;
const AUDIENCE = contract.cacheScope.audience;
const issuerPath = new URL(contract.cacheScope.issuer).pathname;
const grantPath = issuerPath + "/protocol/openid-connect/token";
const bootstrapPath = "/miso/api/v1/auth/bootstrap";
const rolesPath = "/api/v1/auth/roles";
const scope = { installationId: "i", applicationId: "a", environmentId: "e" };

function segment(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

describe("managed server identity", () => {
  let directory: string;
  let origin: string;
  let server: Server;
  // A receiver over plain TLS that requests no client certificate: user and
  // anonymous calls reach it, so the tests can check what those calls carry.
  // The no-certificate proof stays on the strict mTLS server above.
  let plainOrigin: string;
  let plainServer: Server;
  let client: MisoClient;
  let config: MisoClientConfig;
  let grants: {
    form: string;
    peer: string;
    headers: IncomingMessage["headers"];
  }[];
  let requests: {
    path?: string;
    bearer?: string;
    peer: string;
    legacy?: string;
    tenant?: string;
  }[];
  let wrongAudience: boolean;
  let redirect: boolean;
  let rejectNext: number;
  let includeTenant: boolean;
  let legacySnapshot: boolean;
  let issuerRedirect: boolean;
  let malformedGrant: boolean;
  let denyGrant: boolean;
  const signingKey = generateKeyPairSync("rsa", { modulusLength: 2048 });

  function certificate(name: string) {
    const cert = join(directory, name + ".pem");
    const key = join(directory, name + ".key");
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
        "/CN=" + name,
        "-addext",
        "subjectAltName=IP:127.0.0.1",
        "-out",
        cert,
        "-keyout",
        key,
      ],
      { stdio: "ignore" },
    );
    return { cert, key };
  }

  function handle(request: IncomingMessage, response: ServerResponse) {
    const peer = (request.socket as TLSSocket).getPeerCertificate()?.raw;
    const thumbprint = peer
      ? createHash("sha256").update(peer).digest("base64url")
      : "";
    response.setHeader("Content-Type", "application/json");
    if (request.url === grantPath) {
      let form = "";
      request.setEncoding("utf8").on("data", (chunk: string) => {
        form += chunk;
      });
      request.once("end", () => {
        grants.push({ form, peer: thumbprint, headers: request.headers });
        if (issuerRedirect) {
          response
            .writeHead(307, { Location: origin + "/foreign-grant" })
            .end();
          return;
        }
        if (denyGrant) {
          response.writeHead(401).end(JSON.stringify(contract.denial.body));
          return;
        }
        if (malformedGrant) {
          response.end(JSON.stringify({ access_token: "sensitive-reply" }));
          return;
        }
        const claims = {
          iss: origin + issuerPath,
          aud: wrongAudience ? "wrong-service" : [AUDIENCE],
          azp: CLIENT,
          cnf: { "x5t#S256": thumbprint },
          exp: Math.floor(Date.now() / 1000) + 60,
          ...(includeTenant ? { tenantId: "untrusted-tenant" } : {}),
          jti: grants.length,
        };
        const unsigned = [segment({ alg: "RS256" }), segment(claims)].join(".");
        const token =
          unsigned +
          "." +
          sign(
            "RSA-SHA256",
            Buffer.from(unsigned),
            signingKey.privateKey,
          ).toString("base64url");
        response.end(
          JSON.stringify({
            access_token: token,
            token_type: contract.acquisition.response.body.token_type,
            expires_in: contract.acquisition.response.body.expires_in,
          }),
        );
      });
      return;
    }
    const bearer = request.headers.authorization;
    if (thumbprint && bearer?.startsWith("Bearer ")) {
      const [header, payload, signature] = bearer.slice(7).split(".");
      const claims = JSON.parse(Buffer.from(payload, "base64url").toString());
      if (
        !verify(
          "RSA-SHA256",
          Buffer.from(header + "." + payload),
          signingKey.publicKey,
          Buffer.from(signature, "base64url"),
        ) ||
        claims.cnf["x5t#S256"] !== thumbprint ||
        claims.azp !== CLIENT
      ) {
        response.writeHead(401).end();
        return;
      }
    }
    requests.push({
      path: request.url,
      bearer: request.headers.authorization,
      peer: thumbprint,
      legacy: request.headers["x-client-token"] as string | undefined,
      tenant: request.headers["x-tenant-id"] as string | undefined,
    });
    if (redirect) {
      response.writeHead(302, { Location: origin + "/external" }).end();
    } else if (rejectNext > 0) {
      rejectNext -= 1;
      response.writeHead(401).end(JSON.stringify({ code: "rejected" }));
    } else if (request.url === bootstrapPath) {
      const now = Date.now();
      response.end(
        JSON.stringify({
          success: true,
          data: {
            protocolVersion: 1,
            context: scope,
            configuration: { DATABASE_URL: "fixture" },
            issuedAt: new Date(now).toISOString(),
            refreshAfter: new Date(now + 120000).toISOString(),
            expiresAt: new Date(now + 900000).toISOString(),
            ...(legacySnapshot ? { clientToken: "legacy" } : {}),
          },
        }),
      );
    } else {
      response.end(
        JSON.stringify({
          success: true,
          data: { context: scope },
          timestamp: new Date().toISOString(),
        }),
      );
    }
  }

  beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(), "miso-workload-sdk-"));
    const serverMaterial = certificate("server");
    const workOne = certificate("work-one");
    const workTwo = certificate("work-two");
    server = createServer(
      {
        cert: readFileSync(serverMaterial.cert),
        key: readFileSync(serverMaterial.key),
        ca: [readFileSync(workOne.cert), readFileSync(workTwo.cert)],
        requestCert: true,
        rejectUnauthorized: true,
      },
      handle,
    );
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    origin = "https://127.0.0.1:" + (server.address() as AddressInfo).port;
    plainServer = createServer(
      {
        cert: readFileSync(serverMaterial.cert),
        key: readFileSync(serverMaterial.key),
      },
      handle,
    );
    await new Promise<void>((resolve) =>
      plainServer.listen(0, "127.0.0.1", resolve),
    );
    plainOrigin =
      "https://127.0.0.1:" + (plainServer.address() as AddressInfo).port;
  });

  beforeEach(() => {
    grants = [];
    requests = [];
    wrongAudience = false;
    redirect = false;
    rejectNext = 0;
    includeTenant = false;
    legacySnapshot = false;
    issuerRedirect = false;
    malformedGrant = false;
    denyGrant = false;
    jest.spyOn(LoggerService.prototype, "audit").mockResolvedValue();
    const cert = join(directory, "active.pem");
    const key = join(directory, "active.key");
    copyFileSync(join(directory, "work-one.pem"), cert);
    copyFileSync(join(directory, "work-one.key"), key);
    config = {
      controllerUrl: origin + "/miso",
      clientId: CLIENT,
      managedIdentity: true,
      clientSecret: "unused-legacy-secret",
      clientToken: "unused-legacy-token",
      managedIdentityOptions: {
        issuerUrl: origin + issuerPath,
        audience: AUDIENCE,
        certificatePath: cert,
        privateKeyPath: key,
        caPath: join(directory, "server.pem"),
      },
    };
    client = new MisoClient(config);
  });

  afterEach(async () => {
    await client.disconnect();
    jest.restoreAllMocks();
  });
  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await new Promise<void>((resolve) => plainServer.close(() => resolve()));
    rmSync(directory, { recursive: true, force: true });
  });

  /** HttpClient audits on a zero-delay timer; let it run while the audit spy is still installed. */
  async function settleAudit() {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setImmediate(resolve));
  }

  function workload(path = rolesPath) {
    return client.requestWithAuthStrategy("GET", path, {
      methods: ["client-token"],
    });
  }

  /**
   * The managed config with the controller on the plain-TLS receiver; the
   * issuer stays on the strict mTLS server. One object, so every client built
   * from it shares one managed session (sessions are keyed by config).
   */
  function plainConfig(): MisoClientConfig {
    return { ...config, controllerUrl: plainOrigin + "/miso" };
  }

  it("uses the same peer with one cached grant and ignores tenant claims", async () => {
    const withoutTenant = await workload();
    await client.disconnect();
    client = new MisoClient({ ...config });
    grants = [];
    requests = [];
    includeTenant = true;
    const withTenant = await Promise.all([workload(), workload(), workload()]);
    for (const result of withTenant)
      expect(result).toMatchObject({ data: { context: scope } });
    expect(withTenant[0]).toMatchObject({
      data: (withoutTenant as { data: unknown }).data,
    });
    expect(grants).toHaveLength(1);
    expect(Object.fromEntries(new URLSearchParams(grants[0].form))).toEqual(
      contract.acquisition.request.form,
    );
    expect(grants[0].headers["content-type"]).toBe(
      contract.acquisition.request.contentType,
    );
    expect(grants[0].headers["x-tenant-id"]).toBeUndefined();
    expect(grants[0].headers.authorization).toBeUndefined();
    expect(grants[0].headers["x-client-secret"]).toBeUndefined();
    expect(requests).toHaveLength(3);
    for (const request of requests) {
      expect(request).toMatchObject({
        path: "/miso" + rolesPath,
        peer: grants[0].peer,
        bearer: requests[0].bearer,
        legacy: undefined,
        tenant: undefined,
      });
    }
    expect(grants[0].peer).toBeTruthy();
    expect(requests[0].bearer).toMatch(/^Bearer /);
  });

  it("rejects foreign paths, credential export, and redirects", async () => {
    for (const path of [
      origin + "/foreign",
      "/../foreign",
      "/%2e%2e/foreign",
    ]) {
      await expect(workload(path)).rejects.toThrow(
        "Untrusted managed identity request target",
      );
    }
    await expect(client.getEnvironmentToken()).resolves.toBe("");
    expect(grants).toHaveLength(0);
    expect(requests).toHaveLength(0);
    redirect = true;
    await expect(workload()).rejects.toThrow();
    expect(requests.map(({ path }) => path)).toEqual(["/miso" + rolesPath]);
  });

  it("moves the cache to a rotated certificate and renews after a rejected token", async () => {
    await workload();
    copyFileSync(
      join(directory, "work-two.pem"),
      join(directory, "active.pem"),
    );
    copyFileSync(
      join(directory, "work-two.key"),
      join(directory, "active.key"),
    );
    await workload();
    const nextCertificate = new X509Certificate(
      readFileSync(join(directory, "active.pem")),
    );
    const rotated = createHash("sha256")
      .update(nextCertificate.raw)
      .digest("base64url");
    expect(grants.map(({ peer }) => peer)).toEqual([
      expect.any(String),
      rotated,
    ]);
    expect(grants[0].peer).not.toBe(rotated);
    expect(requests[1].bearer).not.toBe(requests[0].bearer);
    rejectNext = 1;
    await expect(workload()).resolves.toMatchObject({ success: true });
    expect(grants).toHaveLength(3);
    expect(requests).toHaveLength(4);
    expect(requests[3].bearer).not.toBe(requests[2].bearer);
    expect(requests[3].peer).toBe(rotated);
  });

  it("retries a replayable managed request once after a 401", async () => {
    await workload();
    rejectNext = 2;
    await expect(workload()).rejects.toThrow();
    expect(grants).toHaveLength(2);
    expect(requests).toHaveLength(3);
    expect(requests[2].bearer).not.toBe(requests[1].bearer);
    for (const method of ["PUT", "DELETE"] as const) {
      rejectNext = 1;
      await expect(
        client.requestWithAuthStrategy(
          method,
          rolesPath,
          { methods: ["client-token"] },
          { name: "replayable" },
        ),
      ).resolves.toMatchObject({ success: true });
    }
    expect(grants).toHaveLength(5);
    expect(requests).toHaveLength(7);
    expect(requests[6].bearer).not.toBe(requests[5].bearer);
  });

  it("does not replay a non-idempotent managed request after a 401", async () => {
    await workload();
    rejectNext = 1;
    await expect(
      client.requestWithAuthStrategy(
        "POST",
        rolesPath,
        { methods: ["client-token"] },
        { name: "once" },
      ),
    ).rejects.toThrow();
    expect(grants).toHaveLength(1);
    expect(requests).toHaveLength(2);
    await workload();
    expect(grants).toHaveLength(2);
    expect(requests[2].bearer).not.toBe(requests[0].bearer);
  });

  it("renews and coalesces requests at the OAuth expiry margin", async () => {
    await workload();
    const now = Date.now();
    jest.spyOn(Date, "now").mockReturnValue(now + 56_000);
    await Promise.all([workload(), workload()]);
    expect(grants).toHaveLength(2);
    expect(requests[1].bearer).toBe(requests[2].bearer);
    expect(requests[1].bearer).not.toBe(requests[0].bearer);
  });

  it("fails a denied shared-fixture grant without legacy fallback", async () => {
    denyGrant = true;
    await expect(workload()).rejects.toThrow(
      /^Managed identity token acquisition failed$/,
    );
    expect(contract.denial.retryWithLegacyIssuer).toBe(false);
    expect(grants).toHaveLength(1);
    expect(grants[0].headers["x-client-secret"]).toBeUndefined();
    expect(requests).toHaveLength(0);
  });

  it("rejects malformed or wrong-audience grants without sending legacy credentials", async () => {
    wrongAudience = true;
    await expect(workload()).rejects.toThrow(
      "Managed identity token acquisition failed",
    );
    expect(requests).toHaveLength(0);
    expect(grants).toHaveLength(1);
  });

  it("rejects malformed or redirected issuer replies and untrusted issuer TLS", async () => {
    malformedGrant = true;
    await expect(workload()).rejects.toThrow(
      /^Managed identity token acquisition failed$/,
    );
    malformedGrant = false;
    issuerRedirect = true;
    await expect(workload()).rejects.toThrow(
      "Managed identity token acquisition failed",
    );
    expect(requests).toHaveLength(0);
    expect(grants).toHaveLength(2);
    const untrusted = new MisoClient({
      ...config,
      managedIdentityOptions: {
        ...config.managedIdentityOptions!,
        caPath: undefined,
      },
    });
    try {
      await expect(
        untrusted.requestWithAuthStrategy("GET", rolesPath, {
          methods: ["client-token"],
        }),
      ).rejects.toThrow("Managed identity token acquisition failed");
      expect(grants).toHaveLength(2);
    } finally {
      await untrusted.disconnect();
    }
  });

  it("keeps explicit user and anonymous calls out of workload acquisition", async () => {
    // The server requires a trusted client certificate. User and anonymous
    // calls carry no workload certificate, so the handshake refuses them before
    // any request or grant; a workload call on the same server then succeeds.
    for (const strategy of [
      { methods: ["bearer", "client-token"], bearerToken: "explicit-user" },
      { methods: [] },
    ] as const) {
      await expect(
        client.requestWithAuthStrategy("GET", rolesPath, {
          ...strategy,
          methods: [...strategy.methods],
        }),
      ).rejects.toThrow(/certificate required/);
    }
    expect(grants).toHaveLength(0);
    expect(requests).toHaveLength(0);
    await expect(workload()).resolves.toMatchObject({ success: true });
    expect(grants).toHaveLength(1);
    expect(requests).toHaveLength(1);
    expect(requests[0].peer).not.toBe("");
    expect(requests[0].peer).toBe(grants[0].peer);
    await settleAudit();
  });

  it("sends user and anonymous calls as given, and never turns a user 401 into a workload call", async () => {
    const plain = plainConfig();
    const user = new MisoClient(plain);
    try {
      for (const strategy of [
        { methods: ["bearer", "client-token"], bearerToken: "explicit-user" },
        { methods: [] },
      ] as const) {
        await expect(
          user.requestWithAuthStrategy("GET", rolesPath, {
            ...strategy,
            methods: [...strategy.methods],
          }),
        ).resolves.toMatchObject({ success: true });
      }
      await expect(
        new InternalHttpClient(plain).authenticatedRequest(
          "GET",
          rolesPath,
          "explicit-user",
          undefined,
          undefined,
          { methods: ["client-token"] },
        ),
      ).resolves.toMatchObject({ success: true });
      expect(grants).toHaveLength(0);
      expect(requests).toEqual([
        expect.objectContaining({
          bearer: "Bearer explicit-user",
          legacy: undefined,
        }),
        expect.objectContaining({ bearer: undefined, legacy: undefined }),
        expect.objectContaining({
          path: "/miso" + rolesPath,
          bearer: "Bearer explicit-user",
          legacy: undefined,
        }),
      ]);
      // A 401 on the user's own bearer comes back as an error: one request, no
      // replay, and no grant, so the workload never answers in the user's place.
      rejectNext = 1;
      await expect(
        user.requestWithAuthStrategy("GET", rolesPath, {
          methods: ["bearer", "client-token"],
          bearerToken: "explicit-user",
        }),
      ).rejects.toThrow();
      expect(grants).toHaveLength(0);
      expect(requests).toHaveLength(4);
      expect(requests[3].bearer).toBe("Bearer explicit-user");
      await settleAudit();
    } finally {
      await user.disconnect();
    }
  });

  it("uses the credential-free transport for an external origin", async () => {
    let received: IncomingMessage["headers"] | undefined;
    const external = createPlainServer((request, response) => {
      received = request.headers;
      response.setHeader("Content-Type", "application/json");
      response.end(
        JSON.stringify({ success: true, timestamp: new Date().toISOString() }),
      );
    });
    await new Promise<void>((resolve) =>
      external.listen(0, "127.0.0.1", resolve),
    );
    try {
      const { port } = external.address() as AddressInfo;
      await client.requestWithAuthStrategy(
        "GET",
        "http://127.0.0.1:" + port,
        {
          methods: ["client-token"],
        },
        undefined,
        { headers: { "x-client-token": "legacy" } },
      );
      expect(received).toBeDefined();
      expect(received?.authorization).toBeUndefined();
      expect(received?.["x-client-token"]).toBeUndefined();
      expect(grants).toHaveLength(0);
    } finally {
      await new Promise<void>((resolve) => external.close(() => resolve()));
    }
  });

  it("rejects managed material in DataClient before initialization", () => {
    for (const managedIdentity of [true, false]) {
      const misoConfig = { ...config, managedIdentity };
      expect(() => new DataClient({ baseUrl: origin, misoConfig })).toThrow(
        "server-only",
      );
    }
    expect(grants).toHaveLength(0);
  });

  it("refuses managed configuration in a browser runtime", () => {
    Object.defineProperty(globalThis, "window", {
      value: {},
      configurable: true,
    });
    try {
      expect(() => new MisoClient({ ...config })).toThrow(
        "Managed identity requires a Node.js server runtime",
      );
    } finally {
      Reflect.deleteProperty(globalThis, "window");
    }
    expect(grants).toHaveLength(0);
  });

  it("bootstraps with the workload credential and reuses it on the runtime client", async () => {
    const runtime = await initSecrets(config);
    try {
      expect(runtime.context).toEqual(scope);
      expect(runtime.secrets.require("DATABASE_URL")).toBe("fixture");
      await runtime.client.requestWithAuthStrategy("GET", rolesPath, {
        methods: ["client-token"],
      });
      expect(grants).toHaveLength(1);
      expect(requests.map(({ path }) => path)).toEqual([
        bootstrapPath,
        "/miso" + rolesPath,
      ]);
      expect(
        requests.every(
          ({ peer, legacy }) => peer === grants[0].peer && !legacy,
        ),
      ).toBe(true);
    } finally {
      await runtime.close();
    }
    await expect(
      runtime.client.requestWithAuthStrategy("GET", rolesPath, {
        methods: ["client-token"],
      }),
    ).rejects.toThrow("closed");
    legacySnapshot = true;
    await expect(initSecrets(config)).rejects.toThrow("protocol-error");
  });

  it("refuses legacy token endpoints in managed mode", async () => {
    for (const path of ["/api/v1/auth/token", "/api/v1/auth/client-token"]) {
      await expect(workload(path)).rejects.toThrow(
        "Legacy token endpoints are unavailable in managed identity mode",
      );
    }
    const api = new AuthTokenApi({ config } as unknown as HttpClient);
    await expect(api.getClientToken()).rejects.toThrow(
      "Browser client token issuance is unavailable in managed identity mode",
    );
    await expect(api.generateClientToken()).rejects.toThrow(
      "Legacy token issuance is unavailable in managed identity mode",
    );
    expect(grants).toHaveLength(0);
    expect(requests).toHaveLength(0);
  });

  it("validates managed configuration at construction", () => {
    const options = config.managedIdentityOptions!;
    const cases: [Partial<MisoClientConfig>, string][] = [
      [
        { managedIdentityOptions: undefined },
        "Missing managed identity configuration",
      ],
      [{ clientId: " " }, "Missing managed identity configuration"],
      [
        {
          managedIdentityOptions: {
            ...options,
            issuerUrl: "http://127.0.0.1" + issuerPath,
          },
        },
        "Invalid managed identity endpoint",
      ],
      [
        {
          managedIdentityOptions: {
            ...options,
            issuerUrl: origin + issuerPath + "?realm=other",
          },
        },
        "Invalid managed identity endpoint",
      ],
      [
        { controllerUrl: "http://127.0.0.1/miso" },
        "Invalid managed identity receiver",
      ],
    ];
    for (const [override, message] of cases) {
      expect(() => new MisoClient({ ...config, ...override })).toThrow(message);
    }
    expect(grants).toHaveLength(0);
  });

  it("refuses a mismatched key and an unreadable trust anchor", async () => {
    const options = config.managedIdentityOptions!;
    const mismatched = new MisoClient({
      ...config,
      managedIdentityOptions: {
        ...options,
        privateKeyPath: join(directory, "work-two.key"),
      },
    });
    const untrusted = new MisoClient({
      ...config,
      managedIdentityOptions: {
        ...options,
        caPath: join(directory, "missing-ca.pem"),
      },
    });
    try {
      await expect(
        mismatched.requestWithAuthStrategy("GET", rolesPath, {
          methods: ["client-token"],
        }),
      ).rejects.toThrow("Managed identity TLS credentials unavailable");
      await expect(
        untrusted.requestWithAuthStrategy("GET", rolesPath, { methods: [] }),
      ).rejects.toThrow("Managed identity receiver trust unavailable");
      expect(grants).toHaveLength(0);
      expect(requests).toHaveLength(0);
    } finally {
      await mismatched.disconnect();
      await untrusted.disconnect();
    }
  });

  it("sends an explicit user token through authenticatedRequest without the workload grant", async () => {
    const internal = new InternalHttpClient(config);
    await expect(
      internal.authenticatedRequest(
        "GET",
        rolesPath,
        "explicit-user",
        undefined,
        undefined,
        { methods: ["client-token"] },
      ),
    ).rejects.toThrow(/certificate required/);
    // No workload certificate and no grant: the handshake refused the user call.
    expect(grants).toHaveLength(0);
    expect(requests).toHaveLength(0);
    await expect(workload()).resolves.toMatchObject({ success: true });
    expect(grants).toHaveLength(1);
    expect(requests).toEqual([
      expect.objectContaining({
        path: "/miso" + rolesPath,
        peer: grants[0].peer,
      }),
    ]);
    expect(requests[0].peer).not.toBe("");
    await settleAudit();
  });

  it("keeps the managed workload bearer out of audit metadata", () => {
    const userToken =
      segment({ alg: "none" }) + "." + segment({ sub: "user-1" }) + ".";
    function metadata(managed: boolean) {
      const request = {
        headers: { authorization: "Bearer " + userToken },
        metadata: { startTime: Date.now(), method: "GET", url: rolesPath },
        misoManagedRequest: managed,
      } as unknown as InternalAxiosRequestConfig;
      const response = {
        config: request,
        status: 200,
        headers: {},
        data: {},
      } as unknown as AxiosResponse;
      return extractRequestMetadata(response, null, config);
    }
    expect(metadata(true)?.authHeader).toBeUndefined();
    expect(metadata(true)?.userId).toBeNull();
    expect(metadata(false)?.authHeader).toBe("Bearer " + userToken);
  });

  it("stays on the legacy client-token path unless managedIdentity is true", async () => {
    const received: IncomingMessage["headers"][] = [];
    const legacy = createPlainServer((request, response) => {
      received.push(request.headers);
      response.setHeader("Content-Type", "application/json");
      response.end(
        JSON.stringify({ success: true, timestamp: new Date().toISOString() }),
      );
    });
    await new Promise<void>((resolve) =>
      legacy.listen(0, "127.0.0.1", resolve),
    );
    try {
      const { port } = legacy.address() as AddressInfo;
      for (const managedIdentity of [undefined, false]) {
        const optionsOnly = {
          ...config,
          managedIdentity,
          clientSecret: undefined,
          clientTokenExpiresAt: new Date(Date.now() + 3_600_000),
        };
        expect(getManagedIdentity(optionsOnly)).toBeUndefined();
        const plain = new MisoClient({
          ...optionsOnly,
          controllerUrl: "http://127.0.0.1:" + port,
        });
        const secure = new MisoClient(optionsOnly);
        try {
          await expect(
            plain.requestWithAuthStrategy("GET", rolesPath, {
              methods: ["client-token"],
            }),
          ).resolves.toMatchObject({ success: true });
          await expect(
            secure.requestWithAuthStrategy("GET", rolesPath, {
              methods: ["client-token"],
            }),
          ).rejects.toThrow();
        } finally {
          await plain.disconnect();
          await secure.disconnect();
        }
      }
      await settleAudit();
      expect(received).toHaveLength(2);
      for (const headers of received) {
        expect(headers["x-client-token"]).toBe("unused-legacy-token");
        expect(headers.authorization).toBeUndefined();
      }
      expect(grants).toHaveLength(0);
      expect(requests).toHaveLength(0);
    } finally {
      await new Promise<void>((resolve) => legacy.close(() => resolve()));
    }
  });

  it("keeps initSecrets on the deployment mode unless managedIdentity is true", async () => {
    const previous = process.env.MISO_AUTH_MODE;
    process.env.MISO_AUTH_MODE = "unknown-fixture-mode";
    try {
      for (const managedIdentity of [false, undefined]) {
        await expect(
          initSecrets({ ...config, managedIdentity }),
        ).rejects.toThrow("unknown-auth-mode");
      }
    } finally {
      if (previous === undefined)
        Reflect.deleteProperty(process.env, "MISO_AUTH_MODE");
      else process.env.MISO_AUTH_MODE = previous;
    }
    expect(grants).toHaveLength(0);
    expect(requests).toHaveLength(0);
  });

  it("neither replays nor clears the workload grant after a 401 on a caller bearer", async () => {
    // Plain-TLS receiver, so the caller-bearer calls reach it. Every client
    // here is built from one config object and shares one managed session.
    const plain = plainConfig();
    const shared = new MisoClient(plain);
    const sharedWorkload = () =>
      shared.requestWithAuthStrategy("GET", rolesPath, {
        methods: ["client-token"],
      });
    try {
      await sharedWorkload();
      rejectNext = 1;
      await expect(
        shared.requestWithAuthStrategy("GET", rolesPath, {
          methods: ["bearer"],
          bearerToken: "explicit-user",
        }),
      ).rejects.toThrow();
      rejectNext = 1;
      await expect(
        new InternalHttpClient(plain).authenticatedRequest(
          "GET",
          rolesPath,
          "explicit-user",
        ),
      ).rejects.toThrow();
      expect(requests).toHaveLength(3);
      expect(requests[1].bearer).toBe("Bearer explicit-user");
      expect(requests[2].bearer).toBe("Bearer explicit-user");
      await sharedWorkload();
      expect(grants).toHaveLength(1);
      expect(requests).toHaveLength(4);
      expect(requests[3].bearer).toBe(requests[0].bearer);
      await settleAudit();
    } finally {
      await shared.disconnect();
    }
  });

  it("fails closed when a replay joins a resolve that began before the 401 cleared the grant", async () => {
    await workload();
    const session = getManagedIdentity(config)!;
    const real = session.credentials.bind(session);
    // Started before the 401 clears the cache, so it settles with the bearer the receiver rejects.
    const joined = real();
    let calls = 0;
    jest
      .spyOn(session, "credentials")
      .mockImplementation(() => (++calls === 2 ? joined : real()));
    rejectNext = 2;
    await expect(workload()).rejects.toThrow();
    expect(calls).toBe(2);
    expect(grants).toHaveLength(1);
    expect(requests).toHaveLength(3);
    expect(requests[1].bearer).toBe(requests[0].bearer);
    expect(requests[2].bearer).toBe(requests[0].bearer);
    await workload();
    expect(grants).toHaveLength(2);
    expect(requests).toHaveLength(4);
    expect(requests[3].bearer).not.toBe(requests[0].bearer);
    await settleAudit();
  });
});
