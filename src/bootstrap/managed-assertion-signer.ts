import { createPublicKey, randomUUID, sign } from "node:crypto";
import { calculateJwkThumbprint } from "jose";
import { readSigningKey } from "./managed-key-file";
import { BootstrapError } from "./types";

export interface SignedClientAssertion {
  assertion: string;
  keyThumbprint: string;
}

async function dockerSigningKey() {
  const key = await readSigningKey();
  const jwk = createPublicKey(key).export({ format: "jwk" });
  const kid = await calculateJwkThumbprint({
    kty: "EC",
    crv: "P-256",
    x: jwk.x!,
    y: jwk.y!,
  });
  return {
    kid,
    sign: async (input: string) =>
      sign("sha256", Buffer.from(input), { key, dsaEncoding: "ieee-p1363" }),
  };
}

/** Sign as the supplied registered client using this application's own key only. */
export async function signAssertion(
  clientId: string,
  issuer: string,
  keyId?: string,
): Promise<SignedClientAssertion> {
  if (typeof window !== "undefined")
    throw new BootstrapError("managed_identity_server_only");
  if (!clientId?.trim() || !issuer.startsWith("https://"))
    throw new BootstrapError("managed_identity_configuration");
  try {
    const signer = keyId ? await azureSigner(keyId) : await dockerSigningKey();
    const iat = Math.floor(Date.now() / 1000);
    const encode = (value: unknown) =>
      Buffer.from(JSON.stringify(value)).toString("base64url");
    const input = `${encode({ alg: "ES256", kid: signer.kid, typ: "JWT" })}.${encode(
      {
        iss: clientId,
        sub: clientId,
        aud: issuer,
        iat,
        exp: iat + 60,
        jti: randomUUID(),
      },
    )}`;
    const signature = await signer.sign(input);
    return {
      assertion: `${input}.${signature.toString("base64url")}`,
      keyThumbprint: signer.kid,
    };
  } catch (error) {
    if (error instanceof BootstrapError) throw error;
    throw new BootstrapError("signing_key_unavailable");
  }
}

async function azureSigner(keyId: string) {
  const azure =
    // eslint-disable-next-line @typescript-eslint/no-var-requires -- Bootstrap is a Node-only package entry.
    require("./managed-azure-signer") as typeof import("./managed-azure-signer");
  return azure.azureSigningKey(keyId);
}
