import type { RequestHandler } from 'express';
import { AppError } from '@aifabrix/miso-client';

const sessionCookie = 'miso_access_token';
const sessionCookiePattern = /(?:^|;\s*)miso_access_token=([A-Za-z0-9._%-]+)(?=;|$)/;

interface DemoAuthOptions {
  browser?: { controllerUrl: string; redirectUri: string };
  verifyLegacyUser: (token: string) => Promise<boolean>;
}

/** Require a Miso user session before serving demo data. */
export function requireDemoUser({ browser, verifyLegacyUser }: DemoAuthOptions): RequestHandler {
  const sessionUrl = browser && `${browser.controllerUrl.replace(/\/+$/, '')}/api/v1/auth/session`;
  const appOrigin = browser && new URL(browser.redirectUri).origin;
  return async (req, res, next) => {
    try {
      if (!sessionUrl) {
        const token = req.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
        if (!token || !(await verifyLegacyUser(token))) {
          throw new AppError('Sign in to use the test API', 401);
        }
        next();
        return;
      }

      const cookie = req.get('Cookie')?.match(sessionCookiePattern)?.[1];
      if (!cookie) throw new AppError('Sign in to use the test API', 401);
      if (!['GET', 'HEAD'].includes(req.method) && req.get('Origin') !== appOrigin) {
        throw new AppError('The request must originate from Miso Test', 403);
      }

      const session = await fetch(sessionUrl, {
        headers: { Cookie: `${sessionCookie}=${cookie}` },
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
      });
      if ([401, 403].includes(session.status))
        throw new AppError('Sign in to use the test API', 401);
      if (!session.ok) throw new AppError('Miso session verification is unavailable', 503);
      const result = await session.json();
      if (result.data?.authenticated !== true || !result.data.user?.id) {
        throw new AppError('Sign in to use the test API', 401);
      }
      const rotated = session.headers
        .getSetCookie()
        .find((header) => header.startsWith(`${sessionCookie}=`));
      res.locals.misoUserToken = decodeURIComponent(
        rotated?.match(sessionCookiePattern)?.[1] ?? cookie
      );
      if (rotated) res.append('Set-Cookie', rotated);
      next();
    } catch (error) {
      next(
        error instanceof AppError
          ? error
          : new AppError('Miso session verification is unavailable', 503)
      );
    }
  };
}
