import axios from "axios";
import { createHash } from "node:crypto";
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import type { MisoClientConfig } from "../types/config.types";
import { getManagedIdentity } from "../utils/managed-identity";
import { managedFailure } from "../utils/managed-settings";
import { joinApiRoot } from "../utils/url-join";
import {
  parseReceiverPolicy,
  type ManagedReceiverOptions,
  type ManagedReceiverPolicy,
} from "./receiver-policy";

/** Node-only verifier. Local JWT validity is necessary, but Miso remains the policy authority. */
export class ManagedReceiverVerifier {
  private readonly session: NonNullable<ReturnType<typeof getManagedIdentity>>;
  private readonly jwks: ReturnType<typeof createRemoteJWKSet>;
  private readonly key: string;
  private readonly options: ManagedReceiverOptions;
  private readonly maxAge: number;
  private readonly cache = new Map<
    string,
    { policy: ManagedReceiverPolicy; until: number }
  >();
  private readonly pending = new Map<string, Promise<ManagedReceiverPolicy>>();

  constructor(config: MisoClientConfig, options: ManagedReceiverOptions) {
    const session = getManagedIdentity(config);
    const maxAge = options.maxAgeSeconds ?? 60;
    if (
      !session ||
      !config.applicationKey ||
      !options.applicationId ||
      !options.environmentId ||
      !Number.isFinite(maxAge) ||
      maxAge < 0 ||
      maxAge > 60
    )
      throw managedFailure("managed_receiver_configuration");
    const algorithms = options.algorithms ?? ["RS256"];
    if (
      !algorithms.length ||
      algorithms.some(
        (a) =>
          ![
            "RS256",
            "RS384",
            "RS512",
            "PS256",
            "PS384",
            "PS512",
            "ES256",
            "ES384",
            "ES512",
          ].includes(a),
      )
    )
      throw managedFailure("managed_receiver_configuration");
    this.session = session;
    this.key = config.applicationKey;
    this.options = { ...options, algorithms: [...algorithms] };
    this.maxAge = maxAge;
    this.jwks = createRemoteJWKSet(
      new URL(session.settings.issuer + "/protocol/openid-connect/certs"),
      { timeoutDuration: 5000, cooldownDuration: 30000, cacheMaxAge: 60000 },
    );
  }

  /** Verify every incoming token, including on a policy cache hit. */
  async verify(token: string): Promise<ManagedReceiverPolicy> {
    const payload = await this.verifyToken(token);
    const cacheKey = createHash("sha256")
      .update(
        JSON.stringify([
          payload.iss,
          payload.sub,
          payload.azp,
          this.key,
          this.options.environmentId,
          token,
        ]),
      )
      .digest("hex");
    const hit = this.cache.get(cacheKey);
    if (hit && hit.until > Date.now()) return structuredClone(hit.policy);
    this.cache.delete(cacheKey);
    let pending = this.pending.get(cacheKey);
    if (!pending) {
      pending = this.readPolicy(token, payload, cacheKey).finally(() =>
        this.pending.delete(cacheKey),
      );
      this.pending.set(cacheKey, pending);
    }
    return structuredClone(await pending);
  }

  private async verifyToken(token: string): Promise<JWTPayload> {
    try {
      if (typeof token !== "string" || !token || token.length > 65536)
        throw new Error();
      const { payload } = await jwtVerify(token, this.jwks, {
        issuer: this.session.settings.issuer,
        audience: this.key,
        algorithms: this.options.algorithms,
        requiredClaims: ["sub", "azp", "exp", "iat", "typ"],
      });
      if (
        typeof payload.azp !== "string" ||
        !payload.azp ||
        !payload.sub ||
        payload.typ !== "Bearer" ||
        typeof payload.exp !== "number" ||
        !Number.isSafeInteger(payload.exp)
      )
        throw new Error();
      return payload;
    } catch {
      throw managedFailure("managed_caller_invalid", 401);
    }
  }

  private async readPolicy(
    token: string,
    payload: JWTPayload,
    cacheKey: string,
  ): Promise<ManagedReceiverPolicy> {
    const started = Date.now();
    try {
      const own = await this.session.credentials();
      const response = await axios.create().post(
        joinApiRoot(this.session.receiver.href, "/api/v1/auth/validate"),
        { token },
        {
          headers: { Authorization: `Bearer ${own.token}` },
          adapter: "http",
          proxy: false,
          httpsAgent: own.agent,
          maxRedirects: 0,
          timeout: 10000,
          signal: AbortSignal.timeout(10000),
          maxContentLength: 262144,
        },
      );
      const policy = parseReceiverPolicy(response.data, this.key, this.options);
      const until = Math.min(
        started + this.maxAge * 1000,
        payload.exp! * 1000,
        Date.parse(policy.expiresAt),
      );
      if (payload.exp! * 1000 <= Date.now())
        throw managedFailure("managed_caller_invalid", 401);
      if (until > Date.now()) {
        if (this.cache.size >= 512)
          this.cache.delete(this.cache.keys().next().value!);
        this.cache.set(cacheKey, { policy, until });
      }
      return policy;
    } catch (error) {
      const status = axios.isAxiosError(error)
        ? error.response?.status
        : undefined;
      throw managedFailure(
        "managed_policy_denied",
        status === 401 || status === 403 ? status : 503,
      );
    }
  }
}
