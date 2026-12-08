/**
 * Environment configuration loader
 * Provides environment variable loading with defaults and validation
 */

import type { MisoClientConfig } from '@aifabrix/miso-client';

function requiredUrl(name: string, value: string | undefined, allowLoopback = false): string {
  if (!value) throw new Error(`${name} is required in managed mode`);
  try {
    const url = new URL(value);
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      (url.protocol !== 'https:' && !(allowLoopback && loopback && url.protocol === 'http:'))
    )
      throw new Error();
    return url.href;
  } catch {
    throw new Error(`${name} must be a trusted URL in managed mode`);
  }
}

/** Server workload settings are kept separate from browser session settings. */
export function loadManagedDemoConfig(env: NodeJS.ProcessEnv = process.env) {
  const controllerUrl = requiredUrl('MISO_CONTROLLER_URL', env.MISO_CONTROLLER_URL);
  const browserControllerUrl = requiredUrl(
    'MISO_WEB_SERVER_URL',
    env.MISO_WEB_SERVER_URL || controllerUrl
  );
  const appUrl = new URL(requiredUrl('MISO_APP_PUBLIC_URL', env.MISO_APP_PUBLIC_URL, true));
  const appBasePath = appUrl.pathname.replace(/\/+$/, '');
  if (appBasePath && !/^(?:\/[A-Za-z0-9._~-]+)+$/.test(appBasePath))
    throw new Error('MISO_APP_PUBLIC_URL has an invalid virtual directory');
  appUrl.pathname = `${appBasePath}/`;
  const clientId = env.MISO_CLIENTID || env.MISO_CLIENT_ID;
  if (!clientId?.endsWith('-key'))
    throw new Error('MISO_CLIENTID must identify the registered key client in managed mode');
  if (!env.KEYCLOAK_REALM || !env.KEYCLOAK_CLIENT_ID)
    throw new Error('KEYCLOAK_REALM and KEYCLOAK_CLIENT_ID are required in managed mode');
  const authServerUrl = requiredUrl('KEYCLOAK_SERVER_URL', env.KEYCLOAK_SERVER_URL);
  const config: MisoClientConfig = {
    controllerUrl,
    clientId,
    applicationKey: env.APP_NAME || 'miso-test',
    managedIdentity: true,
    keycloak: {
      authServerUrl,
      authServerPublicUrl: env.KEYCLOAK_PUBLIC_SERVER_URL
        ? requiredUrl('KEYCLOAK_PUBLIC_SERVER_URL', env.KEYCLOAK_PUBLIC_SERVER_URL)
        : undefined,
      realm: env.KEYCLOAK_REALM,
      clientId: env.KEYCLOAK_CLIENT_ID,
    },
  };
  return {
    config,
    appBasePath,
    browser: { controllerUrl: browserControllerUrl, redirectUri: appUrl.href },
  };
}

/**
 * Load and validate environment variables
 * @returns Configuration object with environment variables
 */
export function loadEnvConfig(): {
  port: number;
  nodeEnv: string;
  misoControllerUrl: string;
  misoClientId: string;
  misoClientSecret: string;
  misoAllowedOrigins: string[];
  misoLogLevel: string;
} {
  const port = parseInt(process.env.PORT || '3083', 10);
  const nodeEnv = process.env.NODE_ENV || 'development';
  const misoControllerUrl = process.env.MISO_CONTROLLER_URL || '';
  const misoClientId = process.env.MISO_CLIENTID || '';
  const misoClientSecret = process.env.MISO_CLIENTSECRET || '';
  const managed = process.env.MISO_AUTH_MODE === 'managed';
  const misoLogLevel = process.env.MISO_LOG_LEVEL || 'info';

  // Parse allowed origins
  const allowedOriginsStr = process.env.MISO_ALLOWED_ORIGINS || '';
  const misoAllowedOrigins = allowedOriginsStr
    ? allowedOriginsStr
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean)
    : ['http://localhost:3083'];

  // Validate required variables in production
  if (!managed && nodeEnv === 'production') {
    if (!misoControllerUrl) {
      throw new Error('MISO_CONTROLLER_URL is required in production');
    }
    if (!misoClientId) {
      throw new Error('MISO_CLIENTID is required in production');
    }
    if (!misoClientSecret) {
      throw new Error('MISO_CLIENTSECRET is required in production');
    }
  }

  return {
    port,
    nodeEnv,
    misoControllerUrl,
    misoClientId,
    misoClientSecret,
    misoAllowedOrigins,
    misoLogLevel,
  };
}
