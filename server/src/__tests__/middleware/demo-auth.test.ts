import express from 'express';
import request from 'supertest';
import { requireDemoUser } from '../../middleware/demo-auth';

const browser = {
  controllerUrl: 'https://platform.example/miso',
  redirectUri: 'https://platform.example/miso-test/',
};

function createApp(options: Parameters<typeof requireDemoUser>[0]) {
  const app = express();
  app.use(requireDemoUser(options));
  app.get('/api/users', (_req, res) => res.json({ users: [] }));
  app.post('/api/users', (_req, res) => res.sendStatus(201));
  app.use(
    (
      error: { statusCode: number },
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      res.sendStatus(error.statusCode);
    }
  );
  return app;
}

afterEach(() => jest.restoreAllMocks());

it('denies anonymous requests and verifies only the Miso session cookie for managed requests', async () => {
  const verify = jest
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async () =>
      Response.json({ data: { authenticated: true, user: { id: 'user-id' } } })
    );
  const app = createApp({ browser, verifyLegacyUser: async () => false });
  await request(app).get('/api/users').expect(401);
  await request(app)
    .post('/api/users')
    .set('Cookie', 'miso_access_token=issued')
    .set('Origin', 'https://elsewhere.example')
    .expect(403);
  expect(verify).not.toHaveBeenCalled();

  await request(app)
    .get('/api/users')
    .set('Cookie', 'unrelated=value; miso_access_token=issued')
    .expect(200);
  expect(verify).toHaveBeenCalledWith(
    'https://platform.example/miso/api/v1/auth/session',
    expect.objectContaining({ headers: { Cookie: 'miso_access_token=issued' }, redirect: 'error' })
  );
  await request(app)
    .post('/api/users')
    .set('Cookie', 'miso_access_token=issued')
    .set('Origin', 'https://platform.example')
    .expect(201);
  verify.mockResolvedValueOnce(Response.json({ data: { authenticated: false } }));
  await request(app).get('/api/users').set('Cookie', 'miso_access_token=expired').expect(401);
  verify.mockRejectedValueOnce(new Error('Controller offline'));
  await request(app).get('/api/users').set('Cookie', 'miso_access_token=issued').expect(503);
});

it('requires a verified user bearer in legacy mode', async () => {
  const app = createApp({ verifyLegacyUser: async (token) => token === 'verified-user' });
  await request(app).get('/api/users').set('x-client-token', 'application-only').expect(401);
  await request(app).get('/api/users').set('Authorization', 'Bearer invalid').expect(401);
  await request(app).get('/api/users').set('Authorization', 'Bearer verified-user').expect(200);
});
