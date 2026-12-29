import { generateKeyPairSync } from "node:crypto";
import { SignJWT, createLocalJWKSet } from "jose";
import axios from "axios";
import { ManagedReceiverVerifier } from "../../../src/bootstrap/receiver-verifier";
import type { MisoClientConfig } from "../../../src/types/config.types";
import fixture from "../../fixtures/managed-identity/receiver-policy-contract.json";

const issuer = "https://issuer.example/realms/miso";
const key = generateKeyPairSync("rsa", { modulusLength: 2048 });
const publicJwk = {
  ...key.publicKey.export({ format: "jwk" }),
  kty: "RSA",
  kid: "issuer-key",
  alg: "RS256",
};
const post = jest.fn();
jest.mock("axios", () => {
  const actual = jest.requireActual("axios");
  return {
    ...actual,
    __esModule: true,
    default: {
      ...actual.default,
      create: jest.fn(() => ({ post: (...args: unknown[]) => post(...args) })),
    },
  };
});
jest.mock("jose", () => ({
  ...jest.requireActual("jose"),
  createRemoteJWKSet: jest.fn(() => createLocalJWKSet({ keys: [publicJwk] })),
}));
jest.mock("../../../src/utils/managed-identity", () => ({
  getManagedIdentity: () => ({
    receiver: new URL("https://miso.example/miso"),
    settings: { issuer },
    credentials: async () => ({
      token: "own-receiver-token",
      agent: undefined,
    }),
  }),
}));
const config: MisoClientConfig = {
  clientId: "receiver-key",
  applicationKey: "dataplane",
  managedIdentity: true,
};
const options = {
  applicationId: "receiver-app",
  environmentId: "receiver-environment",
};
let now: number;
const token = (claims: Record<string, unknown> = {}) =>
  new SignJWT({ azp: "caller-key", typ: "Bearer", ...claims })
    .setSubject("caller-sub")
    .setIssuer(issuer)
    .setAudience("dataplane")
    .setIssuedAt()
    .setExpirationTime(Math.floor(now / 1000) + 300)
    .setProtectedHeader({ alg: "RS256", kid: "issuer-key" })
    .sign(key.privateKey);
const policy = () => ({
  ...fixture.response,
  expiresAt: new Date(now + 300000).toISOString(),
});

beforeEach(() => {
  now = Date.now();
  post.mockReset();
  post.mockImplementation(async () => ({
    data: { success: true, data: policy() },
  }));
});
afterEach(() => jest.restoreAllMocks());

it("uses the receiver bearer to ask about the locally verified caller and caches for at most 60 seconds", async () => {
  const verifier = new ManagedReceiverVerifier(config, options);
  const caller = await token();
  const answer = await verifier.verify(caller);
  expect(answer).toEqual(policy());
  expect(post).toHaveBeenCalledWith(
    "https://miso.example/miso/api/v1/auth/validate",
    { token: caller },
    expect.objectContaining({
      headers: { Authorization: "Bearer own-receiver-token" },
      maxRedirects: 0,
    }),
  );
  answer.permissions.push("forged:grant");
  expect((await verifier.verify(caller)).permissions).toEqual(
    fixture.response.permissions,
  );
  expect(post).toHaveBeenCalledTimes(1);
  jest.spyOn(Date, "now").mockReturnValue(now + 61000);
  await verifier.verify(caller);
  expect(post).toHaveBeenCalledTimes(2);
});

it("never shares an answer between distinct authorized clients or tokens", async () => {
  const verifier = new ManagedReceiverVerifier(config, options);
  await verifier.verify(await token());
  await verifier.verify(await token({ azp: "other-key" }));
  expect(post).toHaveBeenCalledTimes(2);
});

it("coalesces requests and never retains a caller's permission beyond its expiry", async () => {
  const verifier = new ManagedReceiverVerifier(config, options);
  const caller = await new SignJWT({ azp: "caller-key", typ: "Bearer" })
    .setSubject("caller")
    .setIssuer(issuer)
    .setAudience("dataplane")
    .setIssuedAt()
    .setExpirationTime(Math.floor(now / 1000) + 2)
    .setProtectedHeader({ alg: "RS256", kid: "issuer-key" })
    .sign(key.privateKey);
  await Promise.all([verifier.verify(caller), verifier.verify(caller)]);
  expect(post).toHaveBeenCalledTimes(1);
  jest.useFakeTimers();
  jest.setSystemTime(now + 3000);
  try {
    await expect(verifier.verify(caller)).rejects.toMatchObject({
      statusCode: 401,
    });
  } finally {
    jest.useRealTimers();
  }
  expect(post).toHaveBeenCalledTimes(1);
});

it.each(["issuer", "audience", "expiry", "key", "azp", "typ"])(
  "refuses wrong %s before asking Miso",
  async (field) => {
    const claims = {
      iss: issuer,
      aud: "dataplane",
      sub: "caller",
      typ: "Bearer",
      azp: "caller-key",
      iat: Math.floor(now / 1000),
      exp: Math.floor(now / 1000) + 300,
    };
    if (field === "issuer") claims.iss = "https://attacker.example";
    if (field === "audience") claims.aud = "other";
    if (field === "expiry") claims.exp = 1;
    if (field === "azp") claims.azp = "";
    if (field === "typ") claims.typ = "ID";
    const signing =
      field === "key"
        ? generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey
        : key.privateKey;
    const caller = await new SignJWT(claims)
      .setProtectedHeader({ alg: "RS256", kid: "issuer-key" })
      .sign(signing);
    await expect(
      new ManagedReceiverVerifier(config, options).verify(caller),
    ).rejects.toMatchObject({ statusCode: 401 });
    expect(post).not.toHaveBeenCalled();
  },
);

it("fails closed on revocation, outage, human masquerade, or wrong receiver response", async () => {
  const caller = await token();
  const verifier = new ManagedReceiverVerifier(config, {
    ...options,
    maxAgeSeconds: 0,
  });
  post.mockRejectedValueOnce({
    isAxiosError: true,
    response: { status: 403, data: { token: caller } },
  });
  await expect(verifier.verify(caller)).rejects.toMatchObject({
    statusCode: 403,
    message: "managed_policy_denied",
  });
  post.mockRejectedValueOnce(new Error(caller));
  await expect(verifier.verify(caller)).rejects.toMatchObject({
    statusCode: 503,
    message: "managed_policy_denied",
  });
  post.mockResolvedValueOnce({
    data: {
      ...policy(),
      receiver: { ...policy().receiver, environmentId: "other" },
    },
  });
  await expect(verifier.verify(caller)).rejects.toMatchObject({
    statusCode: 503,
  });
});

it("refuses unsafe startup cache or algorithm settings", () => {
  for (const maxAgeSeconds of [61, -1, NaN, Infinity])
    expect(
      () => new ManagedReceiverVerifier(config, { ...options, maxAgeSeconds }),
    ).toThrow();
  expect(
    () =>
      new ManagedReceiverVerifier(config, {
        ...options,
        algorithms: ["HS256"],
      }),
  ).toThrow();
});

it("the receiver reads the issuer keys on the internal address, naming the public host", () => {
  const { createRemoteJWKSet } = jest.requireMock("jose") as {
    createRemoteJWKSet: jest.Mock;
  };
  createRemoteJWKSet.mockClear();
  const session = jest.requireMock("../../../src/utils/managed-identity") as {
    getManagedIdentity: () => { settings: Record<string, unknown> };
  };
  const internal = {
    issuer,
    certsUrl:
      "https://keycloak-app.example.test/realms/r/protocol/openid-connect/certs",
    forwardedHeaders: {
      "X-Forwarded-Host": "public.example.test",
      "X-Forwarded-Proto": "https",
    },
  };
  const original = session.getManagedIdentity;
  session.getManagedIdentity = () => ({ ...original(), settings: internal });
  try {
    new ManagedReceiverVerifier(config, options);
  } finally {
    session.getManagedIdentity = original;
  }
  expect(createRemoteJWKSet).toHaveBeenCalledWith(
    new URL(internal.certsUrl),
    expect.objectContaining({ headers: internal.forwardedHeaders }),
  );
});
