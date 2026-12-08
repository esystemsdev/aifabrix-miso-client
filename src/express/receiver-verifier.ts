import type { RequestHandler } from "express";
import type { ManagedReceiverVerifier } from "../bootstrap/receiver-verifier";
import { MisoClientError } from "../utils/errors";
import { asyncHandler } from "./async-handler";
import { AppError } from "./error-types";

/** Require an independently verified managed caller and every named receiver permission. */
export function requireManagedIdentity(
  verifier: Pick<ManagedReceiverVerifier, "verify">,
  permissions: readonly string[],
): RequestHandler {
  const required = [...permissions];
  return asyncHandler(async (req, res, next) => {
    const bearer = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization ?? "");
    if (
      !bearer ||
      req.headers["x-client-token"] !== undefined ||
      req.headers["x-client-secret"] !== undefined ||
      req.headers["x-client-id"] !== undefined
    )
      throw new AppError("Managed caller authentication required", 401);
    try {
      const policy = await verifier.verify(bearer[1]);
      if (
        required.some((permission) => !policy.permissions.includes(permission))
      )
        throw new AppError("Managed caller permission denied", 403);
      res.locals.managedIdentity = policy;
    } catch (error) {
      if (error instanceof AppError) throw error;
      const status =
        error instanceof MisoClientError ? error.statusCode : undefined;
      throw new AppError(
        "Managed caller authorization failed",
        status === 401 || status === 403 ? status : 503,
      );
    }
    next();
  }, "requireManagedIdentity");
}
