import type { ManagedDemoConfig } from '../../ManagedDemo';

export function managedCodeExamples({ controllerUrl, redirectUri }: ManagedDemoConfig) {
  const appUrl = JSON.stringify(redirectUri);
  const misoUrl = JSON.stringify(controllerUrl);
  return [
    {
      id: 'miso-browser-sign-in',
      title: 'Start and finish browser sign-in',
      description: 'Call signIn from a button. Run the callback code when Miso returns to the app.',
      code: `import {
  beginBrowserPkceLogin,
  finishBrowserPkceLogin,
} from '@aifabrix/miso-client/browser-pkce';

const config = {
  controllerUrl: ${misoUrl},
  redirectUri: ${appUrl},
};

export async function signIn() {
  window.location.assign(await beginBrowserPkceLogin(config));
}

const query = new URLSearchParams(window.location.search);
if (query.has('code') || query.has('state') || query.has('error')) {
  await finishBrowserPkceLogin(config);
}`,
    },
    {
      id: 'miso-protected-requests',
      title: 'Call the protected test API',
      description: 'After sign-in, same-origin requests include the HttpOnly Miso session cookie.',
      code: `const appUrl = ${appUrl};

export async function get(path: string) {
  const response = await fetch(new URL(path, appUrl), {
    credentials: 'same-origin',
    cache: 'no-store',
  });
  if (response.status === 401) throw new Error('Sign in with Miso first');
  if (!response.ok) throw new Error(\`Request failed (HTTP \${response.status})\`);
  return response.json();
}

const { users } = await get('api/users');
const { roles, permissions } = await get('api/demo/authorization');
console.log({ users, roles, permissions });`,
    },
    {
      id: 'miso-managed-workload',
      title: 'Initialize the server workload',
      description:
        'Run this in Node with the app’s registered signing key and deployment settings.',
      code: `import { MisoClient } from '@aifabrix/miso-client';

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(\`Missing \${name}\`);
  return value;
}

const client = new MisoClient({
  applicationKey: 'miso-test',
  controllerUrl: required('MISO_CONTROLLER_URL'),
  clientId: required('MISO_CLIENTID'),
  managedIdentity: true,
  keycloak: {
    authServerUrl: required('KEYCLOAK_SERVER_URL'),
    realm: required('KEYCLOAK_REALM'),
    clientId: required('KEYCLOAK_CLIENT_ID'),
  },
});
await client.initialize();
await client.updateMyApplicationStatus(
  {
    status: 'healthy',
    url: required('MISO_APP_PUBLIC_URL'),
    internalUrl: required('MISO_APP_INTERNAL_URL'),
    port: Number(required('PORT')),
  },
  { envKey: required('MISO_ENVIRONMENT') }
);`,
    },
  ];
}
