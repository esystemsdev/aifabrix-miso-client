import { useEffect, useState } from 'react';
import { beginBrowserPkceLogin, finishBrowserPkceLogin } from '@aifabrix/miso-client/browser-pkce';
import { Button } from './components/ui/button';
import { LogIn, LogOut, User } from 'lucide-react';

export interface ManagedDemoConfig {
  mode: 'managed';
  controllerUrl: string;
  redirectUri: string;
  workloadReady: boolean;
}

type User = { username: string };
type Session = { authenticated?: boolean; user?: User };

async function sessionRequest(config: ManagedDemoConfig, route: 'session' | 'logout') {
  const response = await fetch(`${config.controllerUrl.replace(/\/+$/, '')}/api/v1/auth/${route}`, {
    method: route === 'logout' ? 'POST' : 'GET',
    credentials: 'include',
    cache: 'no-store',
    redirect: 'error',
  });
  if (route === 'session' && response.status === 401) return null;
  if (!response.ok) throw new Error('Browser session request failed');
  const result = await response.json();
  return result.data as Session | undefined;
}

export function useManagedSession(config?: ManagedDemoConfig) {
  const [user, setUser] = useState<User | null>(null);
  const [pending, setPending] = useState(Boolean(config));
  const [error, setError] = useState('');

  useEffect(() => {
    if (!config) return;
    let active = true;
    const restore = async () => {
      const params = new URLSearchParams(window.location.search);
      if (params.has('code') || params.has('state') || params.has('error')) {
        const callbackUser = (await finishBrowserPkceLogin(config)) as User;
        if (active) setUser(callbackUser);
        return;
      }
      const session = await sessionRequest(config, 'session');
      if (active && session?.authenticated) setUser(session.user ?? { username: 'Signed in' });
    };
    void restore()
      .catch(() => {
        if (active) setError('Could not complete sign-in. Please try again.');
      })
      .finally(() => {
        if (active) setPending(false);
      });
    return () => {
      active = false;
    };
  }, [config]);

  async function changeSession() {
    if (!config) return;
    setPending(true);
    setError('');
    try {
      if (user) {
        await sessionRequest(config, 'logout');
        setUser(null);
      } else {
        window.location.assign(await beginBrowserPkceLogin(config));
      }
    } catch {
      setError(
        user
          ? 'Could not sign out. Please try again.'
          : 'Could not start sign-in. Please try again.'
      );
    } finally {
      setPending(false);
    }
  }

  return { user, pending, error, changeSession };
}

export function ManagedDemo({ session }: { session: ReturnType<typeof useManagedSession> }) {
  const { user, pending, error, changeSession } = session;
  return (
    <section className="demo-sidebar-session" aria-label="Miso account">
      <div className="demo-session-summary">
        <span className="demo-session-icon">
          <User aria-hidden="true" />
        </span>
        <strong aria-live="polite">
          {user?.username || (pending ? 'Checking session…' : 'Signed out')}
        </strong>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button
        variant={user ? 'outline' : 'default'}
        onClick={() => void changeSession()}
        disabled={pending}
      >
        {user ? <LogOut aria-hidden="true" /> : <LogIn aria-hidden="true" />}
        {user ? 'Sign out' : 'Sign in with Miso'}
      </Button>
    </section>
  );
}
