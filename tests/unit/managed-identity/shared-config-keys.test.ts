import { managedSettings } from "../../../src/utils/managed-settings";
import type { MisoClientConfig } from "../../../src/types/config.types";
const config: MisoClientConfig = {
  clientId: "workload-key",
  managedIdentity: true,
  keycloak: {
    authServerUrl: "https://login.example",
    authServerPublicUrl: "https://public.example/auth",
    authServerPrivateUrl: "https://private.example/auth",
    realm: "miso",
    clientId: "miso-controller",
  },
};
it("keeps public issuer/assertion audience separate from the trusted private token URL", () => {
  expect(managedSettings(config)).toMatchObject({
    issuer: "https://public.example/auth/realms/miso",
    tokenUrl:
      "https://private.example/auth/realms/miso/protocol/openid-connect/token",
    audience: "miso-controller",
  });
});
it("refuses credential-bearing URLs, unsupported realms and old options without echoing values", () => {
  for (const authServerPublicUrl of [
    "http://public.example",
    "https://name:secret@public.example",
    "https://public.example?secret=value",
  ]) {
    expect(() =>
      managedSettings({
        ...config,
        keycloak: { ...config.keycloak!, authServerPublicUrl },
      }),
    ).toThrow("managed_identity_endpoint_invalid");
  }
  expect(() =>
    managedSettings({
      ...config,
      keycloak: { ...config.keycloak!, realm: "../other" },
    }),
  ).toThrow("managed_identity_configuration");
  expect(() =>
    managedSettings({ ...config, managedIdentityOptions: { keyId: "" } }),
  ).toThrow("signing_key_invalid");
});
it("logs retained legacy setting names once, without values, and does not change mode", () => {
  const old = process.env.MISO_CLIENTSECRET;
  const spy = jest.spyOn(console, "warn").mockImplementation(() => undefined);
  try {
    process.env.MISO_CLIENTSECRET = "very-secret-value";
    managedSettings(config);
    managedSettings(config);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0]).toContain("MISO_CLIENTSECRET");
    expect(spy.mock.calls[0][0]).not.toContain("very-secret-value");
  } finally {
    if (old === undefined) delete process.env.MISO_CLIENTSECRET;
    else process.env.MISO_CLIENTSECRET = old;
    spy.mockRestore();
  }
});
