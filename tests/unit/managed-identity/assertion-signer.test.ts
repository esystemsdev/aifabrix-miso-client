import { generateKeyPairSync, createPublicKey, verify } from "node:crypto";
import { mkdtemp, writeFile, chmod, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { calculateJwkThumbprint, decodeJwt, decodeProtectedHeader } from "jose";
import { readSigningKey } from "../../../src/bootstrap/managed-key-file";
import { signAssertion } from "../../../src/bootstrap/managed-assertion-signer";

jest.mock("../../../src/bootstrap/managed-key-file", () => {
  const actual = jest.requireActual("../../../src/bootstrap/managed-key-file");
  return { ...actual, readSigningKey: jest.fn(actual.readSigningKey) };
});

describe("private_key_jwt assertion", () => {
  let dir: string;
  let path: string;
  const keys = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const pem = keys.privateKey.export({ type: "pkcs8", format: "pem" });
  const issuer = "https://issuer.example/realms/miso";
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "miso-signing-"));
    path = join(dir, "signing-key.pem");
    await writeFile(path, pem, { mode: 0o600 });
    jest
      .mocked(readSigningKey)
      .mockImplementation(() =>
        jest
          .requireActual("../../../src/bootstrap/managed-key-file")
          .readSigningKey(path),
      );
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
    jest.restoreAllMocks();
  });

  it("signs ES256 with the RFC7638 kid, issuer audience and unique assertions", async () => {
    const one = await signAssertion("app-key", issuer);
    const two = await signAssertion("miso-test-user-switch", issuer);
    const header = decodeProtectedHeader(one.assertion);
    expect(header).toMatchObject({
      alg: "ES256",
      kid: await calculateJwkThumbprint({
        ...keys.publicKey.export({ format: "jwk" }),
        kty: "EC",
      }),
    });
    const claims = decodeJwt(one.assertion);
    expect(claims).toMatchObject({
      iss: "app-key",
      sub: "app-key",
      aud: issuer,
    });
    expect(claims.exp! - claims.iat!).toBe(60);
    expect(decodeJwt(two.assertion)).toMatchObject({
      iss: "miso-test-user-switch",
      sub: "miso-test-user-switch",
    });
    expect(decodeJwt(two.assertion).jti).not.toBe(claims.jti);
    const [h, p, sig] = one.assertion.split(".");
    expect(
      verify(
        "sha256",
        Buffer.from(`${h}.${p}`),
        { key: createPublicKey(pem), dsaEncoding: "ieee-p1363" },
        Buffer.from(sig, "base64url"),
      ),
    ).toBe(true);
  });

  it("reads the replacement key on each signing attempt", async () => {
    const first = await signAssertion("app-key", issuer);
    const next = generateKeyPairSync("ec", { namedCurve: "P-256" });
    await writeFile(
      path,
      next.privateKey.export({ type: "pkcs8", format: "pem" }),
    );
    const second = await signAssertion("app-key", issuer);
    expect(second.keyThumbprint).not.toBe(first.keyThumbprint);
  });

  it.each([0o640, 0o604, 0o000])(
    "refuses unsafe file mode %s without exposing key material",
    async (mode) => {
      await chmod(path, mode);
      await expect(signAssertion("app-key", issuer)).rejects.toThrow(
        "signing_key_unavailable",
      );
    },
  );

  it("names a missing key and rejects other curves", async () => {
    await rm(path);
    await expect(signAssertion("app-key", issuer)).rejects.toThrow(
      "signing_key_missing",
    );
    const wrong = generateKeyPairSync("ec", { namedCurve: "P-384" });
    await writeFile(
      path,
      wrong.privateKey.export({ type: "pkcs8", format: "pem" }),
      { mode: 0o600 },
    );
    await expect(signAssertion("app-key", issuer)).rejects.toThrow(
      "signing_key_invalid",
    );
  });
});
