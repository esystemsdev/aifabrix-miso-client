/**
 * Unit tests for AuthTokenApi
 */

import { AuthTokenApi } from "../../../src/api/auth-token.api";
import { HttpClient } from "../../../src/utils/http-client";
import { AuthStrategy } from "../../../src/types/config.types";
import {
  ValidateTokenRequest,
  ValidateTokenResponse,
  RefreshTokenRequest,
  RefreshTokenResponse,
  ExchangeTokenRequest,
  ExchangeTokenResponse,
  ClientTokenResponse,
  ClientTokenLegacyResponse,
} from "../../../src/api/types/auth.types";

// Mock HttpClient
jest.mock("../../../src/utils/http-client");
const MockedHttpClient = HttpClient as jest.MockedClass<typeof HttpClient>;

describe("AuthTokenApi", () => {
  let authTokenApi: AuthTokenApi;
  let mockHttpClient: jest.Mocked<HttpClient>;
  const originalConsoleError = console.error;

  beforeEach(() => {
    console.error = jest.fn();
    mockHttpClient = {
      request: jest.fn(),
      authenticatedRequest: jest.fn(),
      requestWithAuthStrategy: jest.fn(),
      config: {
        clientId: "test-client-id",
        clientSecret: "test-client-secret",
      },
    } as any;

    MockedHttpClient.mockImplementation(() => mockHttpClient);
    authTokenApi = new AuthTokenApi(mockHttpClient);
  });

  afterEach(() => {
    jest.clearAllMocks();
    console.error = originalConsoleError;
  });

  describe("getClientToken", () => {
    it("should call HttpClient.request when no authStrategy", async () => {
      const mockResponse: ClientTokenResponse = {
        success: true,
        data: {
          token: "client-token-123",
          expiresIn: 3600,
          expiresAt: new Date(Date.now() + 3600000).toISOString(),
        },
        timestamp: new Date().toISOString(),
      };

      mockHttpClient.request.mockResolvedValue(mockResponse);

      const result = await authTokenApi.getClientToken();

      expect(mockHttpClient.request).toHaveBeenCalledWith(
        "POST",
        "/api/v1/auth/client-token",
        undefined,
        {
          headers: {
            "x-client-id": "test-client-id",
          },
        },
      );
      expect(result).toEqual(mockResponse);
    });

    it("should call HttpClient.requestWithAuthStrategy when authStrategy provided", async () => {
      const authStrategy: AuthStrategy = {
        methods: ["bearer"],
      };
      const mockResponse: ClientTokenResponse = {
        success: true,
        data: {
          token: "client-token-456",
          expiresIn: 3600,
          expiresAt: new Date(Date.now() + 3600000).toISOString(),
        },
        timestamp: new Date().toISOString(),
      };

      mockHttpClient.requestWithAuthStrategy.mockResolvedValue(mockResponse);

      const result = await authTokenApi.getClientToken(authStrategy);

      expect(mockHttpClient.requestWithAuthStrategy).toHaveBeenCalledWith(
        "POST",
        "/api/v1/auth/client-token",
        authStrategy,
      );
      expect(result).toEqual(mockResponse);
    });

    it("should handle errors", async () => {
      const error = new Error("Get client token failed");

      mockHttpClient.request.mockRejectedValue(error);

      await expect(authTokenApi.getClientToken()).rejects.toThrow(
        "Get client token failed",
      );
      expect(console.error).toHaveBeenCalledWith(
        "%s %s",
        expect.stringContaining("[AuthTokenApi]"),
        expect.stringContaining("Get client token failed"),
      );
    });
  });

  describe("generateClientToken", () => {
    it("should call HttpClient.request when no authStrategy", async () => {
      const mockResponse: ClientTokenLegacyResponse = {
        success: true,
        token: "legacy-client-token-123",
        expiresIn: 3600,
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
        timestamp: new Date().toISOString(),
      };

      mockHttpClient.request.mockResolvedValue(mockResponse);

      const result = await authTokenApi.generateClientToken();

      expect(mockHttpClient.request).toHaveBeenCalledWith(
        "POST",
        "/api/v1/auth/token",
        undefined,
        {
          headers: {
            "x-client-id": "test-client-id",
            "x-client-secret": "test-client-secret",
          },
        },
      );
      expect(result).toEqual(mockResponse);
    });

    it("should call HttpClient.requestWithAuthStrategy when authStrategy provided", async () => {
      const authStrategy: AuthStrategy = {
        methods: ["bearer"],
      };
      const mockResponse: ClientTokenLegacyResponse = {
        success: true,
        token: "legacy-client-token-456",
        expiresIn: 3600,
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
        timestamp: new Date().toISOString(),
      };

      mockHttpClient.requestWithAuthStrategy.mockResolvedValue(mockResponse);

      const result = await authTokenApi.generateClientToken(authStrategy);

      expect(mockHttpClient.requestWithAuthStrategy).toHaveBeenCalledWith(
        "POST",
        "/api/v1/auth/token",
        authStrategy,
      );
      expect(result).toEqual(mockResponse);
    });

    it("should handle errors", async () => {
      const error = new Error("Generate client token failed");

      mockHttpClient.request.mockRejectedValue(error);

      await expect(authTokenApi.generateClientToken()).rejects.toThrow(
        "Generate client token failed",
      );
      expect(console.error).toHaveBeenCalledWith(
        "%s %s",
        expect.stringContaining("[AuthTokenApi]"),
        expect.stringContaining("Generate client token failed"),
      );
    });
  });

  describe("client token response formats", () => {
    it("normalizes a nested client-token reply and fills defaults", async () => {
      mockHttpClient.request.mockResolvedValueOnce({
        data: { token: "nested" },
      });
      await expect(authTokenApi.getClientToken()).resolves.toMatchObject({
        success: true,
        data: { token: "nested", expiresIn: 0, expiresAt: expect.any(String) },
        timestamp: expect.any(String),
      });
      mockHttpClient.request.mockResolvedValueOnce({
        data: { token: "full", expiresIn: 60, expiresAt: "2030-01-01" },
        timestamp: "2029-01-01",
      });
      await expect(authTokenApi.getClientToken()).resolves.toEqual({
        success: true,
        data: { token: "full", expiresIn: 60, expiresAt: "2030-01-01" },
        timestamp: "2029-01-01",
      });
    });

    it("rejects an unexpected client-token reply", async () => {
      mockHttpClient.request.mockResolvedValueOnce({ data: { other: 1 } });
      await expect(authTokenApi.getClientToken()).rejects.toThrow(
        "Unexpected response format from client-token endpoint",
      );
      mockHttpClient.request.mockResolvedValueOnce({});
      await expect(authTokenApi.getClientToken()).rejects.toThrow(
        "Unexpected response format from client-token endpoint",
      );
    });

    it("normalizes nested and flat legacy token replies", async () => {
      mockHttpClient.request.mockResolvedValueOnce({
        data: { token: "nested", expiresIn: 30, expiresAt: "2030-01-01" },
        timestamp: "2029-01-01",
      });
      await expect(authTokenApi.generateClientToken()).resolves.toEqual({
        success: true,
        token: "nested",
        expiresIn: 30,
        expiresAt: "2030-01-01",
        timestamp: "2029-01-01",
      });
      mockHttpClient.request.mockResolvedValueOnce({ data: { token: "x" } });
      await expect(authTokenApi.generateClientToken()).resolves.toMatchObject({
        token: "x",
        expiresIn: 0,
      });
      mockHttpClient.request.mockResolvedValueOnce({
        token: "flat",
        expiresIn: 45,
        expiresAt: "2030-01-02",
        timestamp: "2029-01-02",
      });
      await expect(authTokenApi.generateClientToken()).resolves.toEqual({
        success: true,
        token: "flat",
        expiresIn: 45,
        expiresAt: "2030-01-02",
        timestamp: "2029-01-02",
      });
      mockHttpClient.request.mockResolvedValueOnce({ token: "bare" });
      await expect(authTokenApi.generateClientToken()).resolves.toMatchObject({
        token: "bare",
        expiresIn: 0,
        expiresAt: expect.any(String),
        timestamp: expect.any(String),
      });
    });

    it("rejects an unexpected legacy token reply", async () => {
      mockHttpClient.request.mockResolvedValueOnce({ data: { token: 1 } });
      await expect(authTokenApi.generateClientToken()).rejects.toThrow(
        "Unexpected response format from token endpoint",
      );
    });
  });

  describe("validateToken", () => {
    it("should call HttpClient.authenticatedRequest with correct parameters", async () => {
      const params: ValidateTokenRequest = {
        token: "test-token",
      };
      const mockResponse: ValidateTokenResponse = {
        success: true,
        data: {
          authenticated: true,
          user: {
            id: "user-123",
            username: "testuser",
            email: "test@example.com",
          },
        },
        timestamp: new Date().toISOString(),
      };

      mockHttpClient.authenticatedRequest.mockResolvedValue(mockResponse);

      const result = await authTokenApi.validateToken(params);

      expect(mockHttpClient.authenticatedRequest).toHaveBeenCalledWith(
        "POST",
        "/api/v1/auth/validate",
        params.token,
        params,
        undefined,
        undefined,
      );
      expect(result).toEqual(mockResponse);
    });

    it("should call HttpClient.authenticatedRequest with authStrategy", async () => {
      const params: ValidateTokenRequest = {
        token: "test-token",
        environment: "production",
        application: "my-app",
      };
      const authStrategy: AuthStrategy = {
        methods: ["bearer"],
      };
      const mockResponse: ValidateTokenResponse = {
        success: true,
        data: {
          authenticated: true,
          user: {
            id: "user-456",
            username: "testuser2",
            email: "test2@example.com",
          },
          expiresAt: new Date(Date.now() + 3600000).toISOString(),
        },
        timestamp: new Date().toISOString(),
      };

      mockHttpClient.authenticatedRequest.mockResolvedValue(mockResponse);

      const result = await authTokenApi.validateToken(params, authStrategy);

      expect(mockHttpClient.authenticatedRequest).toHaveBeenCalledWith(
        "POST",
        "/api/v1/auth/validate",
        params.token,
        params,
        undefined,
        authStrategy,
      );
      expect(result).toEqual(mockResponse);
    });

    it("should handle unauthenticated response", async () => {
      const params: ValidateTokenRequest = {
        token: "invalid-token",
      };
      const mockResponse: ValidateTokenResponse = {
        success: true,
        data: {
          authenticated: false,
        },
        timestamp: new Date().toISOString(),
      };

      mockHttpClient.authenticatedRequest.mockResolvedValue(mockResponse);

      const result = await authTokenApi.validateToken(params);

      expect(mockHttpClient.authenticatedRequest).toHaveBeenCalledWith(
        "POST",
        "/api/v1/auth/validate",
        params.token,
        params,
        undefined,
        undefined,
      );
      expect(result).toEqual(mockResponse);
    });

    it("should handle errors", async () => {
      const params: ValidateTokenRequest = {
        token: "invalid-token",
      };
      const error = new Error("Token validation failed");

      mockHttpClient.authenticatedRequest.mockRejectedValue(error);

      await expect(authTokenApi.validateToken(params)).rejects.toThrow(
        "Token validation failed",
      );
      expect(console.error).toHaveBeenCalledWith(
        "%s %s",
        expect.stringContaining("[AuthTokenApi]"),
        expect.stringContaining("Token validation failed"),
      );
    });
  });

  describe("refreshToken", () => {
    it("should call HttpClient.request when no authStrategy", async () => {
      const params: RefreshTokenRequest = {
        refreshToken: "refresh-token-123",
      };
      const mockResponse: RefreshTokenResponse = {
        success: true,
        data: {
          accessToken: "new-access-token-123",
          refreshToken: "new-refresh-token-123",
          expiresIn: 3600,
        },
        timestamp: new Date().toISOString(),
      };

      mockHttpClient.request.mockResolvedValue(mockResponse);

      const result = await authTokenApi.refreshToken(params);

      expect(mockHttpClient.request).toHaveBeenCalledWith(
        "POST",
        "/api/v1/auth/refresh",
        undefined,
      );
      expect(result).toEqual(mockResponse);
    });

    it("should call HttpClient.requestWithAuthStrategy when authStrategy provided", async () => {
      const params: RefreshTokenRequest = {
        refreshToken: "refresh-token-456",
      };
      const authStrategy: AuthStrategy = {
        methods: ["bearer"],
      };
      const mockResponse: RefreshTokenResponse = {
        success: true,
        data: {
          accessToken: "new-access-token-456",
          refreshToken: "new-refresh-token-456",
          expiresIn: 3600,
        },
        message: "Token refreshed successfully",
        timestamp: new Date().toISOString(),
      };

      mockHttpClient.requestWithAuthStrategy.mockResolvedValue(mockResponse);

      const result = await authTokenApi.refreshToken(params, authStrategy);

      expect(mockHttpClient.requestWithAuthStrategy).toHaveBeenCalledWith(
        "POST",
        "/api/v1/auth/refresh",
        authStrategy,
        undefined,
      );
      expect(result).toEqual(mockResponse);
    });

    it("should call /auth/refresh without JSON body when refreshToken is omitted", async () => {
      const params: RefreshTokenRequest = {};
      const mockResponse: RefreshTokenResponse = {
        success: true,
        data: {
          accessToken: "cookie-session-access-token",
          expiresIn: 3600,
        },
        message: "Token refreshed successfully",
        timestamp: new Date().toISOString(),
      };

      mockHttpClient.request.mockResolvedValue(mockResponse);

      const result = await authTokenApi.refreshToken(params);

      expect(mockHttpClient.request).toHaveBeenCalledWith(
        "POST",
        "/api/v1/auth/refresh",
        undefined,
      );
      expect(result).toEqual(mockResponse);
    });

    it("should ignore refreshToken payload and keep cookie-first browser refresh", async () => {
      const params: RefreshTokenRequest = {
        refreshToken: "browser-refresh-token-guard",
      };
      const mockResponse: RefreshTokenResponse = {
        success: true,
        data: {
          accessToken: "browser-access-token-guard",
          refreshToken: "browser-refresh-token-rotated",
          expiresIn: 3600,
        },
        timestamp: new Date().toISOString(),
      };

      mockHttpClient.request.mockResolvedValue(mockResponse);

      const result = await authTokenApi.refreshToken(params);

      expect(result).toEqual(mockResponse);
      expect(mockHttpClient.request).toHaveBeenCalledTimes(1);
      const [method, endpoint, body] = mockHttpClient.request.mock.calls[0];
      expect(method).toBe("POST");
      expect(endpoint).toBe("/api/v1/auth/refresh");
      expect(endpoint).not.toBe("/api/v1/auth/login/device/refresh");
      expect(body).toBeUndefined();
    });

    it("should handle errors", async () => {
      const params: RefreshTokenRequest = {
        refreshToken: "invalid-refresh-token",
      };
      const error = new Error("Refresh token failed");

      mockHttpClient.request.mockRejectedValue(error);

      await expect(authTokenApi.refreshToken(params)).rejects.toThrow(
        "Refresh token failed",
      );
      expect(console.error).toHaveBeenCalledWith(
        "%s %s",
        expect.stringContaining("[AuthTokenApi]"),
        expect.stringContaining("Refresh token failed"),
      );
    });
  });

  describe("exchangeUserToken", () => {
    it("should call HttpClient.request with body and no client id/secret when no authStrategy", async () => {
      const request: ExchangeTokenRequest = {
        token: "external-token",
      };
      const mockResponse: ExchangeTokenResponse = {
        success: true,
        data: {
          accessToken: "keycloak-access-token",
          tokenExchanged: true,
          expiresIn: 3600,
          expiresAt: new Date(Date.now() + 3600000).toISOString(),
        },
        timestamp: new Date().toISOString(),
      };

      mockHttpClient.request.mockResolvedValue(mockResponse);

      const result = await authTokenApi.exchangeUserToken(request);

      expect(mockHttpClient.request).toHaveBeenCalledWith(
        "POST",
        "/api/v1/auth/token/exchange",
        request,
      );
      expect(mockHttpClient.request).toHaveBeenCalledTimes(1);
      const callConfig = mockHttpClient.request.mock.calls[0];
      expect(callConfig[3]).toBeUndefined();
      expect(result).toEqual(mockResponse);
      expect(result.data.accessToken).toBe("keycloak-access-token");
      expect(result.data.tokenExchanged).toBe(true);
    });

    it("should call HttpClient.requestWithAuthStrategy when authStrategy provided", async () => {
      const request: ExchangeTokenRequest = {
        token: "external-token-456",
      };
      const authStrategy: AuthStrategy = {
        methods: ["bearer"],
      };
      const mockResponse: ExchangeTokenResponse = {
        success: true,
        data: {
          accessToken: "keycloak-token-456",
          tokenExchanged: false,
          expiresIn: 1800,
        },
        timestamp: new Date().toISOString(),
      };

      mockHttpClient.requestWithAuthStrategy.mockResolvedValue(mockResponse);

      const result = await authTokenApi.exchangeUserToken(
        request,
        authStrategy,
      );

      expect(mockHttpClient.requestWithAuthStrategy).toHaveBeenCalledWith(
        "POST",
        "/api/v1/auth/token/exchange",
        authStrategy,
        request,
      );
      expect(result).toEqual(mockResponse);
    });

    it("should handle errors", async () => {
      const request: ExchangeTokenRequest = {
        token: "invalid-external-token",
      };
      const error = new Error("Token exchange failed");

      mockHttpClient.request.mockRejectedValue(error);

      await expect(authTokenApi.exchangeUserToken(request)).rejects.toThrow(
        "Token exchange failed",
      );
      expect(console.error).toHaveBeenCalledWith(
        "%s %s",
        expect.stringContaining("[AuthTokenApi]"),
        expect.stringContaining("Token exchange failed"),
      );
    });
  });
});
