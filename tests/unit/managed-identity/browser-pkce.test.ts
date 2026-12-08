import { beginBrowserPkceLogin, finishBrowserPkceLogin } from "../../../src";
import fixture from "../../fixtures/managed-identity/browser-pkce-contract.json";

const redirectUri = fixture.configuration.request.query.redirectUri;
const options = {
  controllerUrl: "https://miso.example.test/miso",
  redirectUri,
};
let values: Map<string, string>;
let fetchMock: jest.SpiedFunction<typeof fetch>;
let browser: {
  location: { origin: string; href: string };
  history: { replaceState: jest.Mock; state: null };
};

beforeEach(() => {
  values = new Map<string, string>();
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
        const loginUrl = new URL(fixture.login.response.data.loginUrl);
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
