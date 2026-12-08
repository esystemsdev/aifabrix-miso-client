import { generateKeyPairSync, sign, createHash, verify } from "node:crypto";
import { calculateJwkThumbprint } from "jose";
import { azureSigningKey } from "../../../src/bootstrap/managed-azure-signer";
const getKey = jest.fn();
const remoteSign = jest.fn();
const cryptoClient = jest.fn();
jest.mock("@azure/identity", () => ({ ManagedIdentityCredential: jest.fn() }));
jest.mock("@azure/keyvault-keys", () => ({
  KeyClient: jest.fn(() => ({
    getKey: (...args: unknown[]) => getKey(...args),
  })),
  CryptographyClient: jest.fn((...args: unknown[]) => {
    cryptoClient(...args);
    return { sign: (...a: unknown[]) => remoteSign(...a) };
  }),
}));
jest.mock("node:fs", () => ({
  ...jest.requireActual("node:fs"),
  existsSync: () => false,
}));
const keyId = "https://example.vault.azure.net/keys/app-miso-signing";
const key = generateKeyPairSync("ec", { namedCurve: "P-256" });
const jwk = key.publicKey.export({ format: "jwk" });
const record = (version: string) => ({
  id: keyId + "/" + version,
  properties: { enabled: true },
  key: {
    kty: "EC",
    crv: "P-256",
    x: Buffer.from(jwk.x!, "base64url"),
    y: Buffer.from(jwk.y!, "base64url"),
  },
});
beforeEach(() => {
  getKey.mockReset();
  remoteSign.mockReset();
  cryptoClient.mockClear();
});

it("pins the public key's version for sign, then reloads the latest version next time", async () => {
  getKey
    .mockResolvedValueOnce(record("one"))
    .mockResolvedValueOnce(record("two"));
  const signer = await azureSigningKey(keyId);
  expect(signer.kid).toBe(await calculateJwkThumbprint({ ...jwk, kty: "EC" }));
  const input = "header.payload";
  const signature = sign("sha256", Buffer.from(input), {
    key: key.privateKey,
    dsaEncoding: "ieee-p1363",
  });
  remoteSign.mockResolvedValue({ result: signature });
  expect(await signer.sign(input)).toEqual(signature);
  expect(remoteSign).toHaveBeenCalledWith(
    "ES256",
    createHash("sha256").update(input).digest(),
    expect.objectContaining({ abortSignal: expect.anything() }),
  );
  expect(
    verify(
      "sha256",
      Buffer.from(input),
      { key: key.publicKey, dsaEncoding: "ieee-p1363" },
      signature,
    ),
  ).toBe(true);
  await azureSigningKey(keyId);
  expect(cryptoClient.mock.calls.map((c) => c[0])).toEqual([
    keyId + "/one",
    keyId + "/two",
  ]);
});
it("refuses versioned, foreign or credential-bearing references before Azure access", async () => {
  for (const id of [
    keyId + "/one",
    "https://evil.example/keys/app",
    "https://secret@example.vault.azure.net/keys/app",
  ])
    await expect(azureSigningKey(id)).rejects.toThrow("signing_key_invalid");
  expect(getKey).not.toHaveBeenCalled();
});
it("fails closed without leaking Azure error content or keys", async () => {
  getKey.mockRejectedValueOnce(new Error("secret-material"));
  await expect(azureSigningKey(keyId)).rejects.toThrow(
    /^Miso initialization failed \(signing_key_unavailable\)$/,
  );
  getKey.mockResolvedValueOnce({
    ...record("one"),
    properties: { enabled: false },
  });
  await expect(azureSigningKey(keyId)).rejects.toThrow("signing_key_missing");
  getKey.mockResolvedValueOnce(record("one"));
  const signer = await azureSigningKey(keyId);
  remoteSign.mockRejectedValue(new Error("secret-material"));
  await expect(signer.sign("data")).rejects.toThrow(
    /^Miso initialization failed \(signing_key_unavailable\)$/,
  );
});
