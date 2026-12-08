import express from 'express';
import request from 'supertest';
import { disableDemoHttpCaching, mountDemo } from '../../config/ingress';

it('serves assets and API at a virtual directory with or without proxy stripping', async () => {
  const app = express();
  app.get('/assets/app.js', (_req, res) => res.type('js').send('demo'));
  app.get('/api/demo/auth', (_req, res) => res.json({ mode: 'managed' }));
  const mounted = mountDemo(app, '/tools/miso-test');

  await request(mounted).get('/tools/miso-test/assets/app.js').expect(200, 'demo');
  await request(mounted).get('/tools/miso-test/api/demo/auth').expect(200, { mode: 'managed' });
  await request(mounted).get('/api/demo/auth').expect(200, { mode: 'managed' });
  await request(mounted)
    .get('/tools/miso-test?code=example&state=state')
    .expect(308)
    .expect('Location', '/tools/miso-test/?code=example&state=state');
});

it('keeps the existing app listener when there is no configured virtual directory', () => {
  const app = express();
  expect(mountDemo(app, '')).toBe(app);
});

it('returns a full demo response even when the browser sends a previous validator', async () => {
  const app = express();
  app.use(disableDemoHttpCaching);
  app.get('/api/users', (_req, res) => res.json({ users: [] }));
  const mounted = mountDemo(app, '/miso-test');
  const initial = await request(mounted).get('/miso-test/api/users').expect(200);
  await request(mounted)
    .get('/miso-test/api/users')
    .set('If-None-Match', initial.get('ETag')!)
    .expect('Cache-Control', 'no-store')
    .expect(200, { users: [] });
  await request(mounted).get('/api/users').set('If-None-Match', '*').expect(200, { users: [] });
});
