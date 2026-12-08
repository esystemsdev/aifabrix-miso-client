import { createHash } from "node:crypto";
import { calculateJwkThumbprint } from "jose";
import { existsSync } from "node:fs";
import { ManagedIdentityCredential } from "@azure/identity";
import { KeyClient, CryptographyClient } from "@azure/keyvault-keys";
import { BootstrapError } from "./types";
import { SIGNING_KEY_PATH } from "./managed-key-file";

/** Versionless references are resolved once; public JWK and signature use that exact version. */
export async function azureSigningKey(keyId: string) {
  const reference = parseKeyId(keyId);
  if (existsSync(SIGNING_KEY_PATH))
    throw new BootstrapError("signing_key_ambiguous");
  const signal = AbortSignal.timeout(10000);
  try {
    const credential = new ManagedIdentityCredential();
    const key = await new KeyClient(reference.origin, credential, {
      retryOptions: { maxRetries: 0 },
    }).getKey(reference.name, { abortSignal: signal });
    if (key.properties.enabled === false || !key.key)
      throw new BootstrapError("signing_key_missing");
    const jwk = key.key;
    if (
      !key.id ||
      jwk.kty !== "EC" ||
      jwk.crv !== "P-256" ||
      !jwk.x ||
      !jwk.y ||
      jwk.d
    )
      throw new BootstrapError("signing_key_invalid");
    assertVersion(key.id, reference);
    const kid = await calculateJwkThumbprint({
      kty: "EC",
      crv: "P-256",
      x: Buffer.from(jwk.x).toString("base64url"),
      y: Buffer.from(jwk.y).toString("base64url"),
    });
    const client = new CryptographyClient(key.id, credential, {
      retryOptions: { maxRetries: 0 },
    });
    return {
      kid,
      sign: async (input: string) => {
        const digest = createHash("sha256").update(input).digest();
        try {
          const result = await client.sign("ES256", digest, {
            abortSignal: signal,
          });
          if (
            result.result.length !== 64 ||
            (result.keyID !== undefined && result.keyID !== key.id)
          )
            throw new Error();
          return Buffer.from(result.result);
        } catch {
          throw new BootstrapError("signing_key_unavailable");
        }
      },
    };
  } catch (error) {
    if (error instanceof BootstrapError) throw error;
    throw new BootstrapError(
      (error as { statusCode?: number })?.statusCode === 404
        ? "signing_key_missing"
        : "signing_key_unavailable",
    );
  }
}

function parseKeyId(value: string) {
  try {
    const url = new URL(value);
    const match = /^\/keys\/([a-zA-Z0-9-]+)$/.exec(url.pathname);
    if (
      url.protocol !== "https:" ||
      url.port ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !match ||
      !/^[a-zA-Z0-9-]+\.vault\.(azure\.net|azure\.cn|usgovcloudapi\.net)$/.test(
        url.hostname,
      )
    )
      throw new Error();
    return { origin: url.origin, name: match[1] };
  } catch {
    throw new BootstrapError("signing_key_invalid");
  }
}

function assertVersion(
  id: string,
  reference: { origin: string; name: string },
): void {
  const url = new URL(id);
  if (
    url.origin !== reference.origin ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !new RegExp(`^/keys/${reference.name}/[a-zA-Z0-9-]+$`).test(url.pathname)
  )
    throw new BootstrapError("signing_key_invalid");
}
