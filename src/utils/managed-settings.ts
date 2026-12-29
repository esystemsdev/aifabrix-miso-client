import type { MisoClientConfig } from "../types/config.types";
import { MisoClientError } from "./errors";

/** Fixed diagnostics never include a supplied URL, credential or key reference. */
export function managedFailure(code: string, status = 400): MisoClientError {
  return new MisoClientError(
    code,
    undefined,
    undefined,
    status,
    "client-credentials",
  );
}

export function managedUrl(value: string): URL {
  try {
    const url = new URL(value);
    if (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    )
      return url;
  } catch {
    /* No configuration values in errors. */
  }
  throw managedFailure("managed_identity_endpoint_invalid");
}

/**
 * Keycloak names its issuer after the host a request arrives on. A server reaches it on the
 * internal address, so a request there names the public host it stands for: then the issuer, the
 * token's `iss` and the assertion audience are the public ones while the call stays internal.
 * Nothing when both addresses share a host.
 */
export function publicIssuerForwardHeaders(
  publicUrl: URL,
  internalUrl: URL,
): Record<string, string> {
  if (publicUrl.host === internalUrl.host) return {};
  return {
    "X-Forwarded-Host": publicUrl.host,
    "X-Forwarded-Proto": publicUrl.protocol.replace(":", ""),
  };
}

/** Managed config uses existing Keycloak settings; legacy options cannot silently survive. */
export function managedSettings(config: MisoClientConfig) {
  if (
    typeof window !== "undefined" ||
    typeof process === "undefined" ||
    !process.getBuiltinModule
  )
    throw managedFailure("managed_identity_server_only");
  validateOptions(config);
  const kc = config.keycloak;
  if (
    !config.clientId?.trim() ||
    !kc?.realm ||
    !kc.clientId ||
    !/^[a-zA-Z0-9._-]+$/.test(kc.realm)
  )
    throw managedFailure("managed_identity_configuration");
  const issuerBase = kc.authServerPublicUrl || kc.authServerUrl;
  const serverBase = kc.authServerPrivateUrl || kc.authServerUrl;
  const realm = `/realms/${encodeURIComponent(kc.realm)}`;
  const publicUrl = managedUrl(issuerBase);
  const internalUrl = managedUrl(serverBase);
  const issuer = publicUrl.href.replace(/\/+$/, "") + realm;
  const internalRealm = internalUrl.href.replace(/\/+$/, "") + realm;
  const tokenUrl = internalRealm + "/protocol/openid-connect/token";
  const certsUrl = internalRealm + "/protocol/openid-connect/certs";
  const forwardedHeaders = publicIssuerForwardHeaders(publicUrl, internalUrl);
  const { keyId, sign } = signingSource(config);
  logLegacySettings();
  return {
    issuer,
    tokenUrl,
    certsUrl,
    forwardedHeaders,
    audience: kc.clientId,
    keyId,
    sign,
  };
}

/** One key source: the caller's signer, or a key id (option, then MISO_CLIENT_KEY_ID), or the key file. */
function signingSource(config: MisoClientConfig) {
  const options = config.managedIdentityOptions;
  const sign = options?.sign;
  if (
    sign !== undefined &&
    (typeof sign !== "function" || options?.keyId !== undefined)
  )
    throw managedFailure("signing_key_invalid");
  if (sign) return { keyId: undefined, sign };
  const keyId = options?.keyId ?? process.env.MISO_CLIENT_KEY_ID;
  if (keyId !== undefined && (typeof keyId !== "string" || !keyId.trim()))
    throw managedFailure("signing_key_invalid");
  return { keyId, sign: undefined };
}

const warned = new Set<string>();
function logLegacySettings(): void {
  for (const name of [
    "MISO_CLIENTSECRET",
    "MISO_CLIENT_SECRET",
    "MISO_CLIENT_TOKEN_URI",
    "MISO_AUTH_MODE",
  ]) {
    if (process.env[name] !== undefined && !warned.has(name)) {
      warned.add(name);
      // eslint-disable-next-line no-console -- Migration diagnostics include setting names only.
      console.warn(
        `Legacy setting ignored for managed authentication: ${name}`,
      );
    }
  }
}

function validateOptions(config: MisoClientConfig): void {
  for (const name of Object.keys(config.managedIdentityOptions ?? {})) {
    if (name !== "keyId" && name !== "sign")
      throw managedFailure(
        [
          "issuerUrl",
          "audience",
          "certificatePath",
          "privateKeyPath",
          "caPath",
        ].includes(name)
          ? `managed_identity_option_removed: ${name}`
          : "managed_identity_option_removed",
      );
  }
}
