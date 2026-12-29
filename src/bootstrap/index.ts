import { BootstrapError, SecretsRuntime } from "./types";
import { createRuntime, RuntimeState } from "./runtime";
import { credentialSettings, credentialSnapshot } from "./credentials";
import { getManagedIdentity } from "../utils/managed-identity";
import { joinApiRoot } from "../utils/url-join";
import type { MisoClientConfig } from "../types/config.types";
import { abortable, fetchManagedSnapshot } from "./transport";

export type {
  ManagedIdentityOptions,
  ManagedAssertionSigner,
  BootstrapContext,
  BootstrapSnapshot,
  SecretsRuntime,
  RuntimeInvalidationReason,
} from "./types";
export { BootstrapError } from "./types";
export { validateSnapshot } from "./validation";

/**
 * Initialize a Node-only secrets runtime using deployment settings.
 * Managed options select the Keycloak workload flow. Otherwise read deployment mode.
 * @returns Initialized client, secret accessors, subscriptions and close operation.
 * @throws BootstrapError for invalid settings, denied access or unavailable snapshots.
 */
export async function initSecrets(
  config?: MisoClientConfig,
): Promise<SecretsRuntime> {
  if (config?.managedIdentity === true) return managedRuntime(config);
  const mode = process.env.MISO_AUTH_MODE;
  if (mode === undefined || mode === "local") return localRuntime();
  if (mode !== "client-credentials")
    throw new BootstrapError("unknown-auth-mode");
  const settings = credentialSettings();
  const state = new RuntimeState((signal, token) =>
    credentialSnapshot(settings, signal, token),
  );
  try {
    await state.start();
    return await createRuntime(state, state.config(settings.controllerUrl));
  } catch (error) {
    await state.close();
    throw error instanceof BootstrapError
      ? error
      : new BootstrapError("initialization-failed");
  }
}

async function managedRuntime(
  config: MisoClientConfig,
): Promise<SecretsRuntime> {
  const runtimeConfig = { ...config };
  let session;
  try {
    session = getManagedIdentity(runtimeConfig);
  } catch {
    throw new BootstrapError("managed-identity-configuration");
  }
  if (!session) throw new BootstrapError("managed-identity-configuration");
  const url = joinApiRoot(session.receiver.href, "/api/v1/auth/bootstrap");
  const state = new RuntimeState(async (signal) => {
    const operation = AbortSignal.any([signal, AbortSignal.timeout(30000)]);
    const credentials = await abortable(session.credentials(), operation);
    return fetchManagedSnapshot(credentials, url, operation);
  });
  try {
    await state.start();
    return await createRuntime(state, runtimeConfig);
  } catch (error) {
    session.close();
    await state.close();
    throw error instanceof BootstrapError
      ? error
      : new BootstrapError("unavailable");
  }
}

async function localRuntime(): Promise<SecretsRuntime> {
  const state = new RuntimeState();
  try {
    const { loadConfig } = await import("../utils/config-loader.js");
    const config = loadConfig();
    state.local(process.env);
    return await createRuntime(state, config);
  } catch {
    await state.close();
    throw new BootstrapError("local-configuration");
  }
}

export { signAssertion } from "./managed-assertion-signer";
export type { SignedClientAssertion } from "./managed-assertion-signer";
export { ManagedReceiverVerifier } from "./receiver-verifier";
export type {
  ManagedReceiverPolicy,
  ManagedReceiverOptions,
} from "./receiver-policy";
export { createManagedReceiverClient } from "./receiver-client";
export type { ManagedReceiverTarget } from "./receiver-client";
