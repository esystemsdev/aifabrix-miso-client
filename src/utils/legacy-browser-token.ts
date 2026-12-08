import axios from "axios";
import type { MisoClientConfig } from "../types/config.types";
import { resolveControllerUrl } from "./controller-url-resolver";
import { joinApiRoot } from "./url-join";
import { managedFailure, managedUrl } from "./managed-settings";

/** Only the transition browser helper may select the unchanged secret client next to a key client. */
export function legacyBrowserClientId(config: MisoClientConfig): string {
  if (config.managedIdentity !== true) return config.clientId;
  if (!config.clientId.endsWith("-key"))
    throw managedFailure("legacy_browser_client_unavailable");
  return config.clientId.slice(0, -4);
}

/** Isolated legacy mint; never obtains, caches or returns a managed Bearer. */
export async function mintLegacyBrowserToken(
  config: MisoClientConfig,
): Promise<string> {
  const clientId = legacyBrowserClientId(config);
  const secret =
    config.clientSecret ||
    process.env.MISO_CLIENTSECRET ||
    process.env.MISO_CLIENT_SECRET;
  if (!secret) throw managedFailure("legacy_browser_client_unavailable");
  const url = joinApiRoot(
    managedUrl(resolveControllerUrl(config)).href,
    "/api/v1/auth/token",
  );
  // eslint-disable-next-line no-console -- Explicit legacy mint notification; no credential values.
  console.warn("Legacy browser token mint: MISO_CLIENTSECRET");
  try {
    const response = await axios.create().post(url, undefined, {
      headers: { "x-client-id": clientId, "x-client-secret": secret },
      adapter: "http",
      maxRedirects: 0,
      proxy: false,
      timeout: 5000,
      signal: AbortSignal.timeout(5000),
      maxContentLength: 262144,
    });
    const token = response.data?.data?.token ?? response.data?.token;
    if (typeof token !== "string" || !token || token.length > 65536)
      throw new Error();
    return token;
  } catch {
    throw managedFailure("legacy_browser_token_unavailable", 502);
  }
}
