import express, { type Express, type RequestHandler } from 'express';

/** Return full HTTP responses while the DataClient exercises its own cache. */
export const disableDemoHttpCaching: RequestHandler = (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET' || req.method === 'HEAD') {
    delete req.headers['if-none-match'];
    delete req.headers['if-modified-since'];
  }
  next();
};

/** Accept original and stripped prefix paths from the deployment proxy. */
export function mountDemo(app: Express, basePath?: string): Express {
  if (!basePath) return app;
  const ingress = express();
  ingress.use((req, res, next) => {
    if ((req.method === 'GET' || req.method === 'HEAD') && req.path === basePath) {
      // Relative assets and API requests need the directory slash. Preserve the PKCE query.
      res.redirect(308, `${basePath}/${req.originalUrl.slice(basePath.length)}`);
      return;
    }
    next();
  });
  ingress.use(basePath, app);
  ingress.use(app);
  return ingress;
}
