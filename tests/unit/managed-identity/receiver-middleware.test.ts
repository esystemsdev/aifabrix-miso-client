import { requireManagedIdentity } from "../../../src/express/receiver-verifier";
import { MisoClientError } from "../../../src/utils/errors";
import type { Request, Response, NextFunction } from "express";
import fixture from "../../fixtures/managed-identity/receiver-policy-contract.json";

async function invoke(
  headers: Record<string, string>,
  permissions: string[],
  verify = jest.fn().mockResolvedValue(fixture.response),
) {
  const res = {
    locals: {},
    setHeader: jest.fn(),
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
  } as unknown as Response;
  const next = jest.fn();
  const middleware = requireManagedIdentity({ verify }, permissions);
  middleware({ headers } as Request, res, next as NextFunction);
  await new Promise((resolve) => setImmediate(resolve));
  return { res, next, verify };
}
it("stores receiver policy only after the required permission is granted", async () => {
  const { res, next } = await invoke({ authorization: "Bearer token" }, [
    "users:sync",
  ]);
  expect(res.locals.managedIdentity).toEqual(fixture.response);
  expect(next).toHaveBeenCalledWith();
});
it("denies missing grants and conflicting credentials without a context", async () => {
  const denied = await invoke({ authorization: "Bearer token" }, [
    "admin:write",
  ]);
  expect(denied.res.status).toHaveBeenCalledWith(403);
  expect(denied.next).not.toHaveBeenCalled();
  expect(denied.res.locals.managedIdentity).toBeUndefined();
  const conflict = await invoke(
    { authorization: "Bearer token", "x-client-token": "legacy" },
    [],
  );
  expect(conflict.verify).not.toHaveBeenCalled();
  expect(conflict.res.status).toHaveBeenCalledWith(401);
});
it("keeps issuer/policy errors safe and distinguishes outages from denied callers", async () => {
  for (const status of [401, 403, 503]) {
    const result = await invoke(
      { authorization: "Bearer token" },
      [],
      jest
        .fn()
        .mockRejectedValue(
          new MisoClientError("token-secret", undefined, undefined, status),
        ),
    );
    expect(result.res.status).toHaveBeenCalledWith(status);
    expect(result.res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        status,
        detail: "Managed caller authorization failed",
      }),
    );
    expect(result.next).not.toHaveBeenCalled();
  }
});
