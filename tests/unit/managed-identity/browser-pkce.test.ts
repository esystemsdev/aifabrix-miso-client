import {
  beginBrowserPkceLogin,
  BrowserPkceLoginRequiredError,
  finishBrowserPkceLogin,
  getBrowserPkceConfig,
} from "../../../src";
import fixture from "../../fixtures/managed-identity/browser-pkce-contract.json";

const redirectUri = fixture.configuration.request.query.redirectUri;
const options = {
  controllerUrl: "https://miso.example.test/miso",
  redirectUri,
};
let values: Map<string, string>;
let forceInteraction: boolean;
let fetchMock: jest.SpiedFunction<typeof fetch>;
let browser: {
  location: { origin: string; href: string };
  history: { replaceState: jest.Mock; state: null };
};

beforeEach(() => {
  values = new Map<string, string>();
  forceInteraction = false;
  browser = {
    location: { origin: new URL(redirectUri).origin, href: redirectUri },
    history: {
      state: null,
      replaceState: jest.fn((_state, _title, url) => {
        browser.location.href = url;
      }),
    },
  };
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      ...browser,
      sessionStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
        removeItem: (key: string) => values.delete(key),
      },
    },
  });
  fetchMock = jest
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (request, init) => {
      const path = new URL(String(request)).pathname;
      if (path === "/miso" + fixture.configuration.request.path)
        return Response.json(fixture.configuration.response);
      if (path === "/miso" + fixture.login.request.path) {
        const body = JSON.parse(String(init?.body));
        const loginUrl = new URL(
          forceInteraction ? redirectUri : fixture.login.response.data.loginUrl,
        );
        if (forceInteraction) {
          loginUrl.searchParams.set("error", "login_required");
          loginUrl.searchParams.set("state", body.state);
          return Response.json({
            data: { state: body.state, loginUrl: loginUrl.href },
          });
        }
        if (body.idpHint)
          loginUrl.searchParams.set("kc_idp_hint", body.idpHint);
        if (body.silent) loginUrl.searchParams.set("prompt", "none");
        loginUrl.searchParams.set("state", body.state);
        loginUrl.searchParams.set("code_challenge", body.codeChallenge);
        return Response.json({
          data: { state: body.state, loginUrl: loginUrl.href },
        });
      }
      return Response.json(fixture.callback.response);
    });
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "window");
  jest.restoreAllMocks();
});

it("uses the fixture's public routes, exchanges the verifier once and establishes a cookie session", async () => {
  const loginUrl = new URL(await beginBrowserPkceLogin(options));
  const state = loginUrl.searchParams.get("state");
  const code = fixture.callback.request.body.code;
  browser.location.href =
    redirectUri + "?" + new URLSearchParams({ code, state: state! });
  const result = await finishBrowserPkceLogin(options);
  expect(result).toEqual(fixture.callback.response.data.user);
  expect(browser.location.href).toBe(redirectUri);
  expect(values.size).toBe(0);
  expect(fetchMock.mock.calls.map(([, init]) => init?.credentials)).toEqual([
    "omit",
    "omit",
    "include",
  ]);
  for (const [, init] of fetchMock.mock.calls) {
    const headers = new Headers(init?.headers);
    expect(headers.get("authorization")).toBeNull();
    expect(headers.get("x-client-token")).toBeNull();
  }
  const callbackBody = JSON.parse(String(fetchMock.mock.calls[2][1]?.body));
  const hash = Buffer.from(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(callbackBody.codeVerifier),
    ),
  ).toString("base64url");
  expect(callbackBody).toMatchObject({ state, code });
  expect(hash).toBe(loginUrl.searchParams.get("code_challenge"));
  browser.location.href =
    redirectUri + "?" + new URLSearchParams({ code, state: state! });
  await expect(finishBrowserPkceLogin(options)).rejects.toThrow(
    "browser_pkce_invalid_callback",
  );
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

it("scrubs provider callback data and refuses a mismatched state before any exchange", async () => {
  await beginBrowserPkceLogin(options);
  browser.location.href =
    redirectUri + "?code=fixture&state=wrong&session_state=other";
  await expect(finishBrowserPkceLogin(options)).rejects.toThrow(
    "browser_pkce_invalid_callback",
  );
  expect(browser.location.href).toBe(redirectUri);
  expect(values.size).toBe(0);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it("does not fall back when the controller rejects the PKCE callback", async () => {
  const loginUrl = new URL(await beginBrowserPkceLogin(options));
  fetchMock.mockResolvedValueOnce(
    Response.json({ detail: "sensitive" }, { status: 401 }),
  );
  browser.location.href =
    redirectUri +
    "?" +
    new URLSearchParams({
      code: "fixture",
      state: loginUrl.searchParams.get("state")!,
    });
  await expect(finishBrowserPkceLogin(options)).rejects.toThrow(
    "browser_pkce_request_failed",
  );
  expect(values.size).toBe(0);
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

it("reads safe provider metadata and supports a controller without the catalog field", async () => {
  const provider = {
    alias: "azure-entra",
    displayName: "Microsoft Entra ID",
    providerId: "oidc",
  };
  fetchMock.mockResolvedValueOnce(
    Response.json({
      data: {
        ...fixture.configuration.response.data,
        providers: [{ ...provider, internal: "omit" }],
      },
    }),
  );
  await expect(getBrowserPkceConfig(options)).resolves.toEqual({
    ...fixture.configuration.response.data,
    providers: [provider],
  });
  await expect(getBrowserPkceConfig(options)).resolves.toMatchObject({
    providers: [],
  });
});

it("forwards the enabled provider selected on the chooser", async () => {
  const url = new URL(
    await beginBrowserPkceLogin({ ...options, idpHint: "azure-entra" }),
  );
  expect(url.searchParams.get("kc_idp_hint")).toBe("azure-entra");
  expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toMatchObject({
    idpHint: "azure-entra",
  });
});

it.each([false, true])(
  "consumes a matching login_required callback once without exchange (direct=%s)",
  async (direct) => {
    forceInteraction = direct;
    const url = new URL(
      await beginBrowserPkceLogin({ ...options, silent: true }),
    );
    const state = url.searchParams.get("state")!;
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toMatchObject({
      silent: true,
    });
    if (direct) {
      expect(url.pathname).toBe(new URL(redirectUri).pathname);
      expect(url.searchParams.get("error")).toBe("login_required");
    } else {
      expect(url.searchParams.get("prompt")).toBe("none");
    }

    const callback =
      redirectUri +
      "?" +
      new URLSearchParams({ error: "login_required", state });
    browser.location.href = callback;
    await expect(finishBrowserPkceLogin(options)).rejects.toBeInstanceOf(
      BrowserPkceLoginRequiredError,
    );
    expect(browser.location.href).toBe(redirectUri);
    browser.location.href = callback;
    await expect(finishBrowserPkceLogin(options)).rejects.toThrow(
      "browser_pkce_invalid_callback",
    );
    expect(values.size).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  },
);

it.each(["wrong state", "expired", "interactive"])(
  "does not recognize login_required from a %s transaction",
  async (condition) => {
    const url = new URL(
      await beginBrowserPkceLogin({
        ...options,
        silent: condition !== "interactive",
      }),
    );
    const state =
      condition === "wrong state" ? "wrong" : url.searchParams.get("state")!;
    if (condition === "expired") {
      const currentTime = Date.now();
      jest.spyOn(Date, "now").mockReturnValue(currentTime + 300_001);
    }
    browser.location.href =
      redirectUri +
      "?" +
      new URLSearchParams({ error: "login_required", state });
    const error = await finishBrowserPkceLogin(options).catch(
      (failure: unknown) => failure,
    );
    expect(error).not.toBeInstanceOf(BrowserPkceLoginRequiredError);
    expect(error).toMatchObject({ message: "browser_pkce_invalid_callback" });
    expect(browser.location.href).toBe(redirectUri);
    expect(values.size).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  },
);
