import { createContext, useContext, useState, useEffect, useMemo, ReactNode } from 'react';
import {
  DataClient,
  autoInitializeDataClient,
  type ApiRequestOptions,
} from '@aifabrix/miso-client';
import type { ManagedDemoConfig } from '../ManagedDemo';

class FixtureDataClient extends DataClient {
  // The fixture API uses neither controller logging nor browser application tokens.
  protected override misoClient = null;

  protected override request<T>(method: string, endpoint: string, options?: ApiRequestOptions) {
    return super.request<T>(method, endpoint, {
      ...options,
      credentials: 'same-origin',
      skipAuth: true,
    });
  }

  protected override handleAuthError(): void {
    // The sidebar owns the PKCE session, so clear fixture data without a legacy redirect.
    this.clearCache();
  }

  override async getEnvironmentToken(): Promise<string> {
    throw new Error('Managed demo fixtures do not use application tokens');
  }
}

/**
 * Context value for DataClient
 */
interface DataClientContextValue {
  /** DataClient instance */
  dataClient: DataClient | null;
  /** Whether DataClient is initializing */
  isLoading: boolean;
  /** Initialization error, if any */
  error: Error | null;
  /** Current retry attempt number (0 if no retries yet) */
  retryCount: number;
  /** Re-initialize DataClient with auto-config */
  reinitialize: () => Promise<void>;
  /** Set a manually created DataClient instance */
  setManualClient: (client: DataClient) => void;
}

/**
 * Context for DataClient instance
 */
const DataClientContext = createContext<DataClientContextValue | undefined>(undefined);

/**
 * Props for DataClientProvider
 */
interface DataClientProviderProps {
  /** Child components */
  children: ReactNode;
  managed?: ManagedDemoConfig;
  /** Optional initialization options */
  initOptions?: {
    clientTokenUri?: string;
    baseUrl?: string;
    cacheConfig?: boolean;
  };
}

/**
 * Provider component that initializes and provides DataClient instance to all child components
 *
 * @param props - Component props
 * @returns Provider component
 *
 * @example
 * ```tsx
 * <DataClientProvider>
 *   <App />
 * </DataClientProvider>
 * ```
 */
export function DataClientProvider({ children, initOptions, managed }: DataClientProviderProps) {
  const [dataClient, setDataClient] = useState<DataClient | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  /**
   * Maximum number of retry attempts for initialization
   */
  const MAX_RETRIES = 3;

  /**
   * Delay between retry attempts in milliseconds
   */
  const RETRY_DELAY = 2000;

  /**
   * Initialize DataClient with retry logic
   *
   * Attempts to initialize the DataClient with automatic retry on failure.
   * Retries up to MAX_RETRIES times with exponential backoff.
   *
   * @param attempt - Current retry attempt number (default: 0)
   * @returns Promise that resolves when initialization completes (success or final failure)
   */
  const initialize = async (attempt: number = 0): Promise<void> => {
    // Only the outermost attempt toggles global loading; nested retries await
    // inside this call so `finally` must not run until all retries finish.
    if (attempt === 0) {
      setIsLoading(true);
      setError(null);
    }

    try {
      const client = managed
        ? new FixtureDataClient({
            baseUrl: managed.redirectUri,
            misoConfig: { clientId: 'miso-test', controllerUrl: managed.controllerUrl },
            audit: { enabled: false },
          })
        : await autoInitializeDataClient({
            clientTokenUri: initOptions?.clientTokenUri,
            baseUrl: initOptions?.baseUrl,
            cacheConfig: initOptions?.cacheConfig ?? true,
            onError: (err) => {
              setError(err);
            },
          });

      setDataClient(client);
      setRetryCount(0); // Reset retry count on success
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));

      // Retry logic: attempt retry if we haven't exceeded max retries
      if (attempt < MAX_RETRIES) {
        const nextAttempt = attempt + 1;
        setRetryCount(nextAttempt);

        // Exponential backoff: delay increases with each retry
        const delay = RETRY_DELAY * Math.pow(2, attempt);

        // Wait before retrying
        await new Promise((resolve) => setTimeout(resolve, delay));

        // Await nested attempts so this frame's `finally` does not clear loading early
        await initialize(nextAttempt);
        return;
      }

      // Max retries exceeded - set error and stop loading
      setError(error);
      setDataClient(null);
    } finally {
      if (attempt === 0) {
        setIsLoading(false);
      }
    }
  };

  /**
   * Re-initialize DataClient
   *
   * Resets retry count and attempts to initialize DataClient again.
   * Useful for manual retry after an initialization failure.
   *
   * @returns Promise that resolves when re-initialization completes
   */
  const reinitialize = async (): Promise<void> => {
    setRetryCount(0); // Reset retry count for manual reinitialize
    await initialize(0);
  };

  /**
   * Set a manually created DataClient instance
   *
   * Allows setting a DataClient instance that was created outside of the provider.
   * Resets error state and retry count.
   *
   * @param client - DataClient instance to use
   */
  const setManualClient = (client: DataClient): void => {
    setDataClient(client);
    setError(null);
    setIsLoading(false);
    setRetryCount(0);
  };

  // Initialize on mount
  useEffect(() => {
    initialize();
  }, []);

  const value = useMemo(
    () => ({
      dataClient,
      isLoading,
      error,
      retryCount,
      reinitialize,
      setManualClient,
    }),
    [dataClient, isLoading, error, retryCount]
  );

  return <DataClientContext.Provider value={value}>{children}</DataClientContext.Provider>;
}

/**
 * Hook to access DataClient instance from context
 *
 * @returns DataClient context value
 * @throws Error if used outside DataClientProvider
 *
 * @example
 * ```tsx
 * const { dataClient, isLoading, error } = useDataClient();
 *
 * if (isLoading) return <div>Loading...</div>;
 * if (error) return <div>Error: {error.message}</div>;
 * if (!dataClient) return <div>Not initialized</div>;
 *
 * const users = await dataClient.get('/api/users');
 * ```
 */
export function useDataClient() {
  const context = useContext(DataClientContext);

  if (context === undefined) {
    throw new Error('useDataClient must be used within DataClientProvider');
  }

  return context;
}
