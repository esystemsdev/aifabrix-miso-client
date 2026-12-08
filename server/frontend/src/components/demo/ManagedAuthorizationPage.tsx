import { useState } from 'react';
import { RefreshCw, Shield } from 'lucide-react';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader } from '../ui/card';
import { Input } from '../ui/input';
import { useDataClient } from '../../hooks/useDataClient';

type Grants = { roles: string[]; permissions: string[] };

export function ManagedAuthorizationPage() {
  const { dataClient } = useDataClient();
  const [grants, setGrants] = useState<Grants>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');

  async function loadGrants() {
    if (!dataClient) return;
    setPending(true);
    setError('');
    try {
      setGrants(
        await dataClient.get<Grants>('/api/demo/authorization', { cache: { enabled: false } })
      );
    } catch (error) {
      setGrants(undefined);
      setError(error instanceof Error ? error.message : 'Could not load roles and permissions');
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="demo-workspace">
      <header className="demo-page-heading">
        <div>
          <h1>Authorization</h1>
          <p>Inspect the roles and permissions Miso resolved for your session in this app.</p>
        </div>
        <Button onClick={() => void loadGrants()} disabled={!dataClient || pending}>
          <RefreshCw aria-hidden="true" />
          {pending ? 'Loading…' : grants ? 'Reload access' : 'Load my access'}
        </Button>
      </header>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {grants ? (
        <>
          <Input
            aria-label="Filter roles and permissions"
            placeholder="Filter roles and permissions"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          />
          <div className="demo-card-grid">
            {(['roles', 'permissions'] as const).map((kind) => {
              const matches = grants[kind].filter((value) =>
                value.toLowerCase().includes(filter.trim().toLowerCase())
              );
              return (
                <Card key={kind}>
                  <CardHeader>
                    <h2 className="demo-grant-heading">
                      {kind} <span>{grants[kind].length}</span>
                    </h2>
                  </CardHeader>
                  <CardContent>
                    {matches.length ? (
                      <ul className="demo-grants">
                        {matches.map((value) => (
                          <li key={value}>{value}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-muted-foreground text-sm">
                        {filter.trim() ? 'No matches' : `No ${kind} assigned`}
                      </p>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      ) : (
        !error && (
          <Card>
            <CardContent className="demo-empty-state">
              <Shield aria-hidden="true" />
              <p>Load your access to see which roles and permissions apply.</p>
            </CardContent>
          </Card>
        )
      )}
    </section>
  );
}
