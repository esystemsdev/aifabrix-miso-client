import type { MisoClientConfig } from "../types/config.types";
import { InternalHttpClient } from "../utils/internal-http-client";
import { managedFailure, managedUrl } from "../utils/managed-settings";

export interface ManagedReceiverTarget {
  /** Trusted receiver URL supplied by application configuration, never an incoming request. */
  url: string;
  /**
   * Where the calls go when the receiver is reached on another address than `url` (its internal
   * address). Configuration only, https only; every request is pinned to it. The token's audience
   * stays the application key either way.
   */
  connectUrl?: string;
  applicationKey: string;
}

/** Scope a separate managed session to one explicitly configured receiver origin and audience. */
export function createManagedReceiverClient(
  config: MisoClientConfig,
  target: ManagedReceiverTarget,
) {
  if (
    config.managedIdentity !== true ||
    !config.keycloak ||
    !target.applicationKey?.trim()
  )
    throw managedFailure("managed_receiver_configuration");
  managedUrl(target.url);
  const url = managedUrl(target.connectUrl ?? target.url).href;
  return new InternalHttpClient({
    ...config,
    controllerUrl: url,
    controllerPrivateUrl: url,
    controllerPublicUrl: url,
    controllerBasePath: undefined,
    keycloak: { ...config.keycloak, clientId: target.applicationKey },
  });
}
