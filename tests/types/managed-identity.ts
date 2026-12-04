import type { DataClientConfig } from "../../src";
import type { ManagedIdentityOptions } from "../../src/bootstrap";
// @ts-expect-error Protected startup options are exported only by the server entry.
import type { ManagedIdentityOptions as BrowserOptions } from "../../src";

const options: ManagedIdentityOptions = {
  issuerUrl: "https://issuer.example/realms/test",
  audience: "miso-controller",
  certificatePath: "/protected/workload.pem",
  privateKeyPath: "/protected/workload.key",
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
