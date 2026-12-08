import { managedFailure } from "../utils/managed-settings";

/** Receiver-scoped Miso 359.4 policy; no token or private credential is returned. */
export interface ManagedReceiverPolicy {
  authenticated: true;
  application: { id: string; key: string };
  environment: { id: string; key: string };
  receiver: { id: string; key: string; environmentId: string };
  permissions: string[];
  expiresAt: string;
  maxAgeSeconds: number;
}

export interface ManagedReceiverOptions {
  /** Trusted receiver installation ids, normally from initSecrets().context. */
  applicationId: string;
  environmentId: string;
  maxAgeSeconds?: number;
  /** Keycloak access-token algorithms, not the client assertion's algorithm. */
  algorithms?: string[];
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw managedFailure("managed_policy_invalid", 503);
  return value as Record<string, unknown>;
}
function identity(value: unknown) {
  const obj = record(value);
  if (
    typeof obj.id !== "string" ||
    !obj.id ||
    typeof obj.key !== "string" ||
    !obj.key
  )
    throw managedFailure("managed_policy_invalid", 503);
  return { id: obj.id, key: obj.key };
}

/** Accept the documented body and Miso's standard data envelope, with strict scoped fields. */
export function parseReceiverPolicy(
  value: unknown,
  key: string,
  options: ManagedReceiverOptions,
): ManagedReceiverPolicy {
  const envelope = record(value);
  if ("success" in envelope && envelope.success !== true)
    throw managedFailure("managed_policy_invalid", 503);
  const body = record("data" in envelope ? envelope.data : envelope);
  const receiver = record(body.receiver);
  if (
    body.authenticated !== true ||
    receiver.key !== key ||
    receiver.id !== options.applicationId ||
    receiver.environmentId !== options.environmentId ||
    body.maxAgeSeconds !== 60 ||
    typeof body.expiresAt !== "string" ||
    !Number.isFinite(Date.parse(body.expiresAt)) ||
    Date.parse(body.expiresAt) <= Date.now() ||
    !Array.isArray(body.permissions) ||
    !body.permissions.length ||
    body.permissions.some((p) => typeof p !== "string" || !p)
  )
    throw managedFailure("managed_policy_invalid", 503);
  return {
    authenticated: true,
    application: identity(body.application),
    environment: identity(body.environment),
    receiver: {
      id: options.applicationId,
      key,
      environmentId: options.environmentId,
    },
    permissions: [...body.permissions],
    expiresAt: body.expiresAt,
    maxAgeSeconds: 60,
  };
}
