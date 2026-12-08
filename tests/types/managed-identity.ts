import type { DataClientConfig } from "../../src";
import type { ManagedIdentityOptions } from "../../src/bootstrap";
// @ts-expect-error Protected startup options are exported only by the server entry.
import type { ManagedIdentityOptions as BrowserOptions } from "../../src";

const options: ManagedIdentityOptions = {
  keyId: "https://example.vault.azure.net/keys/app-miso-signing",
};
const config: DataClientConfig = {
  baseUrl: "https://api.example",
  misoConfig: {
    clientId: "browser-client",
    // @ts-expect-error DataClient cannot consume managed startup material.
    managedIdentityOptions: options,
  },
};
void config;
