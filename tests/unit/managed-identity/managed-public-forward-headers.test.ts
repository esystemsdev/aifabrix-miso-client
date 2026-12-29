import { managedSettings } from "../../../src/utils/managed-settings";
import type { MisoClientConfig } from "../../../src/types/config.types";

/** Twin of the Python SDK's tests/unit/test_managed_public_forward_headers.py. */
const INTERNAL = "https://keycloak-app.example.test/auth";

function settingsFor(publicUrl: string | undefined, internalUrl = INTERNAL) {
  const config: MisoClientConfig = {
    controllerUrl: "https://miso.example.test",
    clientId: "fixture-workload-key",
    managedIdentity: true,
    keycloak: {
      authServerUrl: internalUrl,
      ...(publicUrl ? { authServerPublicUrl: publicUrl } : {}),
      realm: "miso",
      clientId: "miso-controller",
    },
    managedIdentityOptions: { sign: async () => "assertion" },
  };
  return managedSettings(config);
}

describe("the public host a Keycloak call on the internal address names", () => {
  it.each([
    ["no public URL", undefined, INTERNAL],
    [
      "the same host on another path",
      "https://keycloak-app.example.test/other",
      INTERNAL,
    ],
    [
      "the same host in upper case with its default port",
      "https://SSO.example.test:443",
      "https://sso.example.test",
    ],
  ])(
    "one host sends no forwarded headers: %s",
    (_case, publicUrl, internal) => {
      expect(settingsFor(publicUrl, internal).forwardedHeaders).toEqual({});
    },
  );

  it.each([
    [
      "different hosts",
      "https://platform.example.test/auth",
      {
        "X-Forwarded-Host": "platform.example.test",
        "X-Forwarded-Proto": "https",
      },
    ],
    [
      "upper case with :443",
      "https://PLATFORM.example.test:443/auth",
      {
        "X-Forwarded-Host": "platform.example.test",
        "X-Forwarded-Proto": "https",
      },
    ],
    [
      ":8443 kept",
      "https://platform.example.test:8443/auth",
      {
        "X-Forwarded-Host": "platform.example.test:8443",
        "X-Forwarded-Proto": "https",
      },
    ],
    ["no public URL", undefined, {}],
    ["the same host", "https://keycloak-app.example.test/auth", {}],
  ])(
    "the forwarded pair names the public host and scheme: %s",
    (_case, publicUrl, expected) => {
      const settings = settingsFor(publicUrl);
      expect(settings.forwardedHeaders).toEqual(expected);
      const issuerBase = (publicUrl ?? INTERNAL).replace(/\/+$/, "");
      expect(settings.issuer).toBe(
        new URL(issuerBase).href.replace(/\/+$/, "") + "/realms/miso",
      );
      expect(settings.tokenUrl).toBe(
        INTERNAL + "/realms/miso/protocol/openid-connect/token",
      );
      expect(settings.certsUrl).toBe(
        INTERNAL + "/realms/miso/protocol/openid-connect/certs",
      );
    },
  );
});
