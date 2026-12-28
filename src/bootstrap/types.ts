import type { MisoClient } from "../miso-client";

/** Server-assigned application context. Local mode has no trusted context. */
export interface BootstrapContext {
  readonly installationId: string;
  readonly applicationId: string;
  readonly environmentId: string;
}

export type RuntimeInvalidationReason =
  "authorization-denied" | "snapshot-expired" | "protocol-error" | "closed";

/** One initialized application runtime. Values must never be logged or serialized. */
export interface SecretsRuntime {
  readonly client: MisoClient;
  readonly context: Readonly<BootstrapContext> | undefined;
  readonly secrets: {
    require(name: string): string;
    get(name: string): string | undefined;
  };
  onSecretsChanged(handler: (keys: readonly string[]) => void): () => void;
  onInvalidated(
    handler: (reason: RuntimeInvalidationReason) => void,
  ): () => void;
  close(): Promise<void>;
}

export interface ManagedBootstrapSnapshot {
  protocolVersion: 1;
  issuedAt: string;
  context: BootstrapContext;
  configuration: Record<string, string>;
  refreshAfter: string;
  expiresAt: string;
}

export interface BootstrapSnapshot extends ManagedBootstrapSnapshot {
  clientId: string;
  clientToken: string;
  clientTokenExpiresAt: string;
}

/** Fixed messages prevent transport errors from exposing credentials. */
export class BootstrapError extends Error {
  constructor(public readonly code: string) {
    super(`Miso initialization failed (${code})`);
    this.name = "BootstrapError";
  }
}

/**
 * Signs one private_key_jwt client assertion for `clientId` (as `iss` and `sub`) with `audience`
 * (the realm issuer URL) as `aud`, and returns the compact JWT. The caller owns the key; the SDK
 * never sees it.
 */
export type ManagedAssertionSigner = (
  clientId: string,
  audience: string,
) => Promise<string>;

/** Server-only key reference. Docker always uses /mnt/miso-key/signing-key.pem. */
export interface ManagedIdentityOptions {
  /** Full unversioned Azure Key Vault key id; defaults to MISO_CLIENT_KEY_ID. */
  keyId?: string;
  /**
   * Sign client assertions with the caller's own key instead of a key file or a key reference.
   * Not together with `keyId`; MISO_CLIENT_KEY_ID is then not read.
   */
  sign?: ManagedAssertionSigner;
}
