import axios from "axios";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { managedFailure } from "./managed-settings";
import type { ManagedAssertionSigner } from "../bootstrap/types";

export interface ManagedSignInSettings {
  issuer: string;
  tokenUrl: string;
  /** The issuer keys on the internal address; the issuer's own address when absent. */
  certsUrl?: string;
  /** Sent on every Keycloak call: the public host, when the internal address differs. */
  forwardedHeaders?: Record<string, string>;
  audience: string;
  keyId?: string;
  /** The caller's own signer (managedIdentityOptions.sign); replaces the key file and key id. */
  sign?: ManagedAssertionSigner;
}

const issuerKeys = new WeakMap<
  ManagedSignInSettings,
  ReturnType<typeof createRemoteJWKSet>
>();

/** The issuer's key set, read where the token is requested, naming the public host. */
export function issuerKeySet(settings: ManagedSignInSettings) {
  return createRemoteJWKSet(
    new URL(
      settings.certsUrl ?? settings.issuer + "/protocol/openid-connect/certs",
    ),
    {
      timeoutDuration: 5000,
      cooldownDuration: 30000,
      cacheMaxAge: 60000,
      headers: { ...settings.forwardedHeaders },
    },
  );
}

function issuerJwks(settings: ManagedSignInSettings) {
  let jwks = issuerKeys.get(settings);
  if (!jwks) {
    jwks = issuerKeySet(settings);
    issuerKeys.set(settings, jwks);
  }
  return jwks;
}

/** Late Node-only load: the browser's main entry must not import key or Azure modules. */
async function assertion(
  clientId: string,
  settings: ManagedSignInSettings,
): Promise<string> {
  if (settings.sign) return callerAssertion(settings.sign, clientId, settings);
  const modulePath = ["..", "bootstrap", "managed-assertion-signer"].join("/");
  // eslint-disable-next-line @typescript-eslint/no-var-requires -- Node-only signing boundary.
  const signer = require(
    modulePath,
  ) as typeof import("../bootstrap/managed-assertion-signer");
  return (await signer.signAssertion(clientId, settings.issuer, settings.keyId))
    .assertion;
}

/** The caller's signer: a fixed code on any failure, never its error or its return value. */
async function callerAssertion(
  sign: ManagedAssertionSigner,
  clientId: string,
  settings: ManagedSignInSettings,
): Promise<string> {
  let signed: unknown;
  try {
    signed = await sign(clientId, settings.issuer);
  } catch {
    throw managedFailure("signing_key_unavailable");
  }
  if (typeof signed !== "string" || !signed || signed.length > 65536)
    throw managedFailure("signing_key_unavailable");
  return signed;
}

/** Grant requests have no resource interceptors, redirects, legacy credential or raw errors. */
export async function acquireManagedToken(
  clientId: string,
  settings: ManagedSignInSettings,
) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const signed = await assertion(clientId, settings);
    const started = Date.now();
    try {
      const response = await axios.create().post(
        settings.tokenUrl,
        new URLSearchParams({
          grant_type: "client_credentials",
          client_id: clientId,
          client_assertion_type:
            "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
          client_assertion: signed,
        }).toString(),
        {
          headers: {
            ...settings.forwardedHeaders,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          adapter: "http",
          maxRedirects: 0,
          proxy: false,
          timeout: 10000,
          signal: AbortSignal.timeout(10000),
          maxContentLength: 262144,
        },
      );
      return await parseGrant(response.data, clientId, settings, started);
    } catch (error) {
      if (
        attempt === 0 &&
        axios.isAxiosError(error) &&
        [400, 401].includes(error.response?.status ?? 0) &&
        error.response?.data?.error === "invalid_client"
      )
        continue;
      throw managedFailure("managed_identity_grant_failed", 502);
    }
  }
  throw managedFailure("managed_identity_grant_failed", 502);
}

async function parseGrant(
  data: unknown,
  clientId: string,
  settings: ManagedSignInSettings,
  started: number,
) {
  const {
    access_token: token,
    token_type: kind,
    expires_in: seconds,
  } = (data ?? {}) as Record<string, unknown>;
  if (
    typeof token !== "string" ||
    !token ||
    token.length > 65536 ||
    typeof kind !== "string" ||
    kind.toLowerCase() !== "bearer" ||
    typeof seconds !== "number" ||
    !Number.isSafeInteger(seconds) ||
    seconds <= 0 ||
    seconds > 2147483
  )
    throw new Error();
  const exp = await grantExpiry(token, clientId, settings);
  const expiresAt = Math.min(started + seconds * 1000, exp * 1000);
  if (expiresAt <= Date.now()) throw new Error();
  return {
    token,
    expiresAt,
    renewAt: expiresAt - Math.min(30000, (expiresAt - started) / 10),
  };
}

async function grantExpiry(
  token: string,
  clientId: string,
  settings: ManagedSignInSettings,
): Promise<number> {
  const { payload } = await jwtVerify(token, issuerJwks(settings), {
    issuer: settings.issuer,
    audience: settings.audience,
    algorithms: ["RS256"],
    requiredClaims: ["sub", "azp", "exp", "typ"],
  });
  const { azp, exp, sub, typ } = payload;
  if (
    azp !== clientId ||
    !sub ||
    typ !== "Bearer" ||
    typeof exp !== "number" ||
    !Number.isSafeInteger(exp)
  )
    throw new Error();
  return exp;
}
