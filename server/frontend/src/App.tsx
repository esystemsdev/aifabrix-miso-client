import React, { useEffect, useState } from 'react';
import {
  Settings,
  Radio,
  Database,
  BarChart,
  Shield,
  Code,
  LogIn,
  LogOut,
  User,
  ArrowRight,
  CheckCircle2,
  Server,
  LockKeyhole,
} from 'lucide-react';
import { ConfigurationPage } from './components/demo/ConfigurationPage';
import { ApiTestingPage } from './components/demo/ApiTestingPage';
import { CachingPage } from './components/demo/CachingPage';
import { MonitoringPage } from './components/demo/MonitoringPage';
import { AuthorizationPage } from './components/demo/AuthorizationPage';
import { CodeExamplesPage } from './components/demo/CodeExamplesPage';
import { Toaster } from './components/ui/sonner';
import { toast } from 'sonner';
import Favicon from './imports/Favicon1';
import { useDataClient } from './hooks/useDataClient';
import { Button } from './components/ui/button';
import { ManagedDemo, useManagedSession, type ManagedDemoConfig } from './ManagedDemo';
import { Card, CardContent, CardHeader } from './components/ui/card';
import { ManagedAuthorizationPage } from './components/demo/ManagedAuthorizationPage';
import './demo-workspace.css';

const protectedSections = new Map([
  ['api-testing', 'API Testing'],
  ['caching', 'Caching & Storage'],
  ['monitoring', 'Monitoring & Logs'],
  ['authorization', 'Authorization'],
]);

const sectionStorageKey = 'miso-test:section';

export default function App({ managed }: { managed?: ManagedDemoConfig } = {}) {
  const [activeSection, setActiveSection] = useState(() => {
    try {
      const previous = sessionStorage.getItem(sectionStorageKey);
      if (previous && protectedSections.has(previous)) return previous;
    } catch {
      // Navigation still works when browser storage is disabled.
    }
    return 'configuration';
  });
  const session = useManagedSession(managed);
  const signedIn = Boolean(session.user);
  const { dataClient } = useDataClient();
  useEffect(() => {
    if (managed && !signedIn) dataClient?.clearCache();
  }, [managed, signedIn, dataClient]);

  function navigate(section: string) {
    setActiveSection(section);
    try {
      sessionStorage.setItem(sectionStorageKey, section);
    } catch {
      // Navigation still works when browser storage is disabled.
    }
  }

  const renderContent = () => {
    const sectionTitle = protectedSections.get(activeSection);
    if (managed && !signedIn && sectionTitle) {
      return (
        <section className="demo-workspace">
          <header className="demo-page-heading">
            <h1>{sectionTitle}</h1>
          </header>
          <Card className="demo-signin-card">
            <CardContent className="demo-signin-body">
              <span className="demo-signin-icon">
                <LockKeyhole aria-hidden="true" />
              </span>
              <div>
                <h2>Sign in to continue</h2>
                <p>Use your Miso account to run tests in this section.</p>
              </div>
              <Button onClick={() => void session.changeSession()} disabled={session.pending}>
                <LogIn aria-hidden="true" />
                {session.pending ? 'Please wait…' : 'Sign in with Miso'}
              </Button>
              {session.error && <p className="text-sm text-destructive">{session.error}</p>}
            </CardContent>
          </Card>
        </section>
      );
    }
    switch (activeSection) {
      case 'configuration':
        return managed ? (
          <ManagedConfiguration config={managed} signedIn={signedIn} onNavigate={navigate} />
        ) : (
          <ConfigurationPage />
        );
      case 'api-testing':
        return <ApiTestingPage managed={Boolean(managed)} />;
      case 'caching':
        return <CachingPage />;
      case 'monitoring':
        return <MonitoringPage />;
      case 'authorization':
        return managed ? <ManagedAuthorizationPage /> : <AuthorizationPage />;
      case 'code-examples':
        return <CodeExamplesPage managed={managed} />;
      default:
        return managed ? (
          <ManagedConfiguration config={managed} signedIn={signedIn} onNavigate={navigate} />
        ) : (
          <ConfigurationPage />
        );
    }
  };

  return (
    <div className="flex h-screen bg-background">
      <DemoSidebar
        activeSection={activeSection}
        onSectionChange={navigate}
        session={managed ? session : undefined}
      />
      <main className="flex-1 overflow-auto">{renderContent()}</main>
      <Toaster position="top-right" />
    </div>
  );
}

function ManagedConfiguration({
  config,
  signedIn,
  onNavigate,
}: {
  config: ManagedDemoConfig;
  signedIn: boolean;
  onNavigate: (section: string) => void;
}) {
  return (
    <section className="demo-workspace">
      <header className="demo-page-heading">
        <div>
          <h1>Configuration</h1>
          <p>Connection and session details for Miso Test.</p>
        </div>
      </header>
      <div className="demo-card-grid">
        <Card>
          <CardHeader>
            <h2 className="demo-card-title">
              <Server aria-hidden="true" /> Endpoints
            </h2>
          </CardHeader>
          <CardContent>
            <dl className="demo-details">
              <div>
                <dt>Demo URL</dt>
                <dd>
                  <code>{config.redirectUri}</code>
                </dd>
              </div>
              <div>
                <dt>Miso Controller</dt>
                <dd>
                  <code>{config.controllerUrl}</code>
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <h2 className="demo-card-title">
              <Shield aria-hidden="true" /> Authentication
            </h2>
          </CardHeader>
          <CardContent>
            <dl className="demo-details">
              <div>
                <dt>Application identity</dt>
                <dd className="demo-status">
                  {config.workloadReady && <CheckCircle2 aria-hidden="true" />}
                  {config.workloadReady
                    ? 'Managed identity verified'
                    : 'Managed identity unavailable'}
                </dd>
              </div>
              <div>
                <dt>Browser session</dt>
                <dd>{signedIn ? 'Signed in with Miso' : 'Signed out'}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      </div>
      <div className="demo-quick-actions">
        <Button variant="outline" onClick={() => onNavigate('api-testing')}>
          <Radio /> Open API Testing <ArrowRight />
        </Button>
        <Button variant="outline" onClick={() => onNavigate('authorization')}>
          <Shield /> Open Authorization <ArrowRight />
        </Button>
      </div>
    </section>
  );
}

// Auth status component for sidebar
function AuthSection() {
  const { dataClient, isLoading, error } = useDataClient();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);

  // Check auth status on mount and when dataClient changes
  React.useEffect(() => {
    if (!dataClient) return;

    // Function to handle OAuth callback and update auth state
    const handleAuthCheck = () => {
      // Handle OAuth callback (extract token from hash if present)
      const token = dataClient.handleOAuthCallback();

      if (token) {
        setIsAuthenticated(true);
        toast.success('Authentication successful', {
          description: 'You have been successfully authenticated',
          duration: 3000,
        });
      } else {
        // Check if already authenticated
        setIsAuthenticated(dataClient.isAuthenticated());
      }
    };

    // Check immediately on mount or when dataClient changes
    handleAuthCheck();

    // Listen for hash changes (OAuth redirects use hash fragments)
    const handleHashChange = () => {
      handleAuthCheck();
    };

    window.addEventListener('hashchange', handleHashChange);

    // Also check on window focus (in case hash was set while tab was inactive)
    const handleFocus = () => {
      // Small delay to ensure hash is processed
      setTimeout(handleAuthCheck, 100);
    };

    window.addEventListener('focus', handleFocus);

    return () => {
      window.removeEventListener('hashchange', handleHashChange);
      window.removeEventListener('focus', handleFocus);
    };
  }, [dataClient]);

  const handleLogin = async () => {
    if (!dataClient) {
      toast.error('DataClient not initialized', {
        description: 'Please initialize DataClient first on the Configuration page',
        duration: 5000,
      });
      return;
    }

    setAuthLoading(true);
    try {
      await dataClient.redirectToLogin();
      setAuthLoading(false);
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      toast.error('Login failed', {
        description: errorMessage,
        duration: 10000,
      });
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    if (!dataClient) {
      toast.error('DataClient not initialized');
      return;
    }

    setAuthLoading(true);
    try {
      await dataClient.logout();
      setIsAuthenticated(false);
      toast.success('Logged out successfully');
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      toast.error('Logout failed', { description: errorMessage });
    } finally {
      setAuthLoading(false);
    }
  };

  if (isLoading) {
    return (
      <div className="p-4 border-t border-sidebar-border space-y-2">
        <div className="text-xs text-muted-foreground">Initializing DataClient…</div>
        <div className="text-[10px] text-muted-foreground leading-snug">
          Fetching config from{' '}
          <code className="px-0.5 bg-muted rounded">/api/v1/auth/client-token</code>
          (can take up to ~30s per try).
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 border-t border-sidebar-border space-y-3">
      {error && !dataClient ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-2 py-2 text-[11px] text-destructive">
          <div className="font-medium">Init failed</div>
          <div className="mt-1 break-words text-destructive/90">{error.message}</div>
        </div>
      ) : null}
      {/* Auth Status */}
      <div className="flex items-center gap-2 text-xs">
        <User className="w-3 h-3" />
        <span className={isAuthenticated ? 'text-green-600' : 'text-muted-foreground'}>
          {isAuthenticated ? 'Authenticated' : 'Not authenticated'}
        </span>
      </div>

      {/* Login/Logout Button */}
      {isAuthenticated ? (
        <Button
          variant="outline"
          size="sm"
          className="w-full"
          onClick={handleLogout}
          disabled={authLoading || !dataClient}
        >
          <LogOut className="w-3 h-3 mr-2" />
          {authLoading ? 'Logging out...' : 'Logout'}
        </Button>
      ) : (
        <Button
          variant="default"
          size="sm"
          className="w-full"
          onClick={handleLogin}
          disabled={authLoading || !dataClient}
        >
          <LogIn className="w-3 h-3 mr-2" />
          {authLoading ? 'Redirecting...' : 'Login'}
        </Button>
      )}
    </div>
  );
}

// Custom Sidebar for Demo App
function DemoSidebar({
  activeSection,
  onSectionChange,
  session,
}: {
  activeSection: string;
  onSectionChange: (section: string) => void;
  session?: ReturnType<typeof useManagedSession>;
}) {
  const navigationItems = [
    { id: 'configuration', label: 'Configuration', icon: Settings },
    { id: 'api-testing', label: 'API Testing', icon: Radio },
    { id: 'caching', label: 'Caching & Storage', icon: Database },
    { id: 'monitoring', label: 'Monitoring & Logs', icon: BarChart },
    { id: 'authorization', label: 'Authorization', icon: Shield },
    { id: 'code-examples', label: 'Code Examples', icon: Code },
  ];

  return (
    <div className="w-64 shrink-0 overflow-auto bg-sidebar border-r border-sidebar-border flex flex-col">
      {/* Header */}
      <div className="p-6 border-b border-sidebar-border">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10">
            <Favicon />
          </div>
          <div>
            <h1 className="text-sidebar-foreground font-medium">AI Fabrix</h1>
            <p className="text-sm text-muted-foreground">MISO Data Client</p>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-4" role="navigation" aria-label="Main navigation">
        <ul className="space-y-1">
          {navigationItems.map((item) => {
            const isActive = activeSection === item.id;
            const Icon = item.icon;

            return (
              <li key={item.id}>
                <button
                  onClick={() => onSectionChange(item.id)}
                  className={`
                    w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors
                    ${
                      isActive
                        ? 'bg-sidebar-accent text-sidebar-accent-foreground font-medium'
                        : 'text-sidebar-foreground hover:bg-sidebar-accent/50'
                    }
                  `}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      {session ? <ManagedDemo session={session} /> : <AuthSection />}
    </div>
  );
}
