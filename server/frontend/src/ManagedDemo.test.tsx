import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { beginBrowserPkceLogin } from '@aifabrix/miso-client/browser-pkce';
import { ManagedDemo, useManagedSession, type ManagedDemoConfig } from './ManagedDemo';
import App from './App';
import { DataClientProvider } from './contexts/DataClientContext';

vi.mock('@aifabrix/miso-client/browser-pkce', () => ({
  beginBrowserPkceLogin: vi.fn(),
  finishBrowserPkceLogin: vi.fn(),
}));

afterEach(() => {
  sessionStorage.removeItem('miso-test:section');
});

function SessionControl({ config }: { config: ManagedDemoConfig }) {
  const session = useManagedSession(config);
  return <ManagedDemo session={session} />;
}

it('offers sign-in inside the protected page and keeps its selection for the return', async () => {
  const config = {
    mode: 'managed' as const,
    controllerUrl: 'https://controller.example/miso',
    redirectUri: 'https://app.example/miso-test/',
    workloadReady: true,
  };
  const request = vi.fn(async () => new Response(null, { status: 401 }));
  vi.mocked(beginBrowserPkceLogin).mockRejectedValueOnce(new Error('Unavailable'));
  vi.stubGlobal('fetch', request);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addListener() {}, removeListener() {} }));
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <DataClientProvider managed={config}>
          <App managed={config} />
        </DataClientProvider>
      )
    );
    const navigation = [...container.querySelectorAll('nav button')];
    await act(async () =>
      navigation.find((button) => button.textContent === 'API Testing')!.click()
    );
    const signIn = container.querySelector<HTMLButtonElement>('main button')!;
    expect(signIn.textContent).toBe('Sign in with Miso');
    expect(sessionStorage.getItem('miso-test:section')).toBe('api-testing');
    await act(async () => signIn.click());
    expect(beginBrowserPkceLogin).toHaveBeenCalledWith(config);
    expect(container.querySelector('main')!.textContent).toContain('Could not start sign-in');
    expect(request).toHaveBeenCalledTimes(1);
    await act(async () =>
      navigation.find((button) => button.textContent === 'Code Examples')!.click()
    );
    const examples = container.querySelector('main')!.textContent!;
    expect(examples).toContain('beginBrowserPkceLogin');
    expect(examples).toContain('api/demo/authorization');
    expect(examples).not.toContain('client-token');
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

it('restores and signs out of the cookie session without an application token', async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ data: { authenticated: true, user: { username: 'Demo user' } } })
    )
    .mockResolvedValueOnce(Response.json({ data: {} }));
  vi.stubGlobal('fetch', request);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <SessionControl
          config={{
            mode: 'managed',
            controllerUrl: 'https://controller.example/miso',
            redirectUri: 'https://app.example/miso-test/',
            workloadReady: true,
          }}
        />
      )
    );
    expect(container.textContent).toContain('Demo user');
    await act(async () => container.querySelector('button')!.click());
    expect(container.textContent).toContain('Signed out');
    expect(
      request.mock.calls.map(([url, options]) => [
        new URL(url).pathname,
        options.method,
        options.credentials,
        options.headers,
      ])
    ).toEqual([
      ['/miso/api/v1/auth/session', 'GET', 'include', undefined],
      ['/miso/api/v1/auth/logout', 'POST', 'include', undefined],
    ]);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

it('uses the managed session for API testing without requesting a legacy token', async () => {
  const config = {
    mode: 'managed' as const,
    controllerUrl: 'https://controller.example/miso',
    redirectUri: 'https://app.example/miso-test/',
    workloadReady: true,
  };
  const request = vi.fn(async (url: string) => {
    if (url.endsWith('/session')) {
      return Response.json({ data: { authenticated: true, user: { username: 'Demo user' } } });
    }
    if (url.endsWith('/api/demo/authorization')) {
      return Response.json({ roles: ['test-reader'], permissions: ['apps:read'] });
    }
    return url.endsWith('/api/users/1')
      ? new Response(null, { status: 401 })
      : Response.json([{ id: 1 }]);
  });
  vi.stubGlobal('fetch', request);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addListener() {}, removeListener() {} }));
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <DataClientProvider managed={config}>
          <App managed={config} />
        </DataClientProvider>
      )
    );
    expect(container.textContent).toContain('Demo user');
    const buttons = () => [...container.querySelectorAll('button')];
    await act(async () =>
      buttons()
        .find((button) => button.textContent === 'API Testing')!
        .click()
    );
    await act(async () =>
      buttons()
        .find((button) => button.textContent?.includes('GET /api/users'))!
        .click()
    );
    expect(request).toHaveBeenCalledWith(
      'https://app.example/miso-test/api/users',
      expect.objectContaining({ method: 'GET', credentials: 'same-origin', headers: new Headers() })
    );
    await act(async () =>
      buttons()
        .find((button) => button.textContent?.includes('GET /api/users/:id'))!
        .click()
    );
    expect(container.textContent).toContain('Authentication required');
    await act(async () =>
      buttons()
        .find((button) => button.textContent === 'Authorization')!
        .click()
    );
    await act(async () =>
      buttons()
        .find((button) => button.textContent === 'Load my access')!
        .click()
    );
    expect(container.textContent).toContain('test-reader');
    expect(container.textContent).toContain('apps:read');
    expect(request.mock.calls.map(([url]) => url)).toEqual([
      'https://controller.example/miso/api/v1/auth/session',
      'https://app.example/miso-test/api/users',
      'https://app.example/miso-test/api/users/1',
      'https://app.example/miso-test/api/demo/authorization',
    ]);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
