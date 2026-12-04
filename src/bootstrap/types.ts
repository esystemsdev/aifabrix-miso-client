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

/** Protected deployment settings for a Node workload already enrolled in Miso. */
export interface ManagedIdentityOptions {
  /** Trusted HTTPS Keycloak realm issuer, including /realms/<realm>. */
  issuerUrl: string;
  /** Expected receiving API audience. Miso enforces it on incoming tokens. */
  audience: string;
  certificatePath: string;
  privateKeyPath: string;
  caPath?: string;
}
