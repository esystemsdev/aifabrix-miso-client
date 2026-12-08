import axios from "axios";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { managedFailure } from "./managed-settings";
import type { SignedClientAssertion } from "../bootstrap/managed-assertion-signer";

export interface ManagedSignInSettings {
  issuer: string;
  tokenUrl: string;
  audience: string;
  keyId?: string;
}

const issuerKeys = new WeakMap<
  ManagedSignInSettings,
  ReturnType<typeof createRemoteJWKSet>
>();

function issuerJwks(settings: ManagedSignInSettings) {
  let jwks = issuerKeys.get(settings);
  if (!jwks) {
    jwks = createRemoteJWKSet(
      new URL(settings.issuer + "/protocol/openid-connect/certs"),
      { timeoutDuration: 5000, cooldownDuration: 30000, cacheMaxAge: 60000 },
    );
    issuerKeys.set(settings, jwks);
  }
  return jwks;
}

/** Late Node-only load: the browser's main entry must not import key or Azure modules. */
async function assertion(
  clientId: string,
  settings: ManagedSignInSettings,
): Promise<SignedClientAssertion> {
  const modulePath = ["..", "bootstrap", "managed-assertion-signer"].join("/");
  // eslint-disable-next-line @typescript-eslint/no-var-requires -- Node-only signing boundary.
  const signer = require(
    modulePath,
  ) as typeof import("../bootstrap/managed-assertion-signer");
  return signer.signAssertion(clientId, settings.issuer, settings.keyId);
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
          client_assertion: signed.assertion,
        }).toString(),
        {
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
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
