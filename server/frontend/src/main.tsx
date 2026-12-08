// Ensure Node.js polyfills are available globally before any other imports
// Load comprehensive globals first, then specific module stubs
import './stubs/node-globals';
import './stubs/buffer';
import './stubs/util';
import './stubs/process';
import './stubs/events';

import { useEffect, useState } from 'react';
import type { ManagedDemoConfig } from './ManagedDemo';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { DataClientProvider } from './contexts/DataClientContext';
import { ThemeProvider } from 'next-themes';

type DemoConfig = ManagedDemoConfig | { mode: 'legacy' };

function DemoEntry() {
  const [config, setConfig] = useState<DemoConfig>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const url = new URL('./api/demo/auth', window.location.href);
    void fetch(url, { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data = (await response.json()) as DemoConfig;
        if (data.mode !== 'legacy' && data.mode !== 'managed') throw new Error();
        setConfig(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);
  if (failed)
    return (
      <p role="alert" className="m-8">
        Could not load Miso Test configuration.
      </p>
    );
  if (!config)
    return (
      <p role="status" className="m-8">
        Loading Miso Test…
      </p>
    );
  const managed = config.mode === 'managed' ? config : undefined;
  return (
    <DataClientProvider managed={managed}>
      <App managed={managed} />
    </DataClientProvider>
  );
}

createRoot(document.getElementById('root')!).render(
  <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
    <DemoEntry />
  </ThemeProvider>
);
