/**
 * Environment configuration tests
 */

import { loadEnvConfig, loadManagedDemoConfig } from '../../config/env';

describe('loadEnvConfig', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    // Reset environment variables
    jest.resetModules();
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('should load default values when environment variables are not set', () => {
    delete process.env.PORT;
    delete process.env.NODE_ENV;
    delete process.env.MISO_CONTROLLER_URL;
    delete process.env.MISO_CLIENTID;
    delete process.env.MISO_CLIENTSECRET;
    delete process.env.MISO_ALLOWED_ORIGINS;
    delete process.env.MISO_LOG_LEVEL;

    const config = loadEnvConfig();

    expect(config.port).toBe(3083);
    expect(config.nodeEnv).toBe('development');
    expect(config.misoControllerUrl).toBe('');
    expect(config.misoClientId).toBe('');
    expect(config.misoClientSecret).toBe('');
    expect(config.misoAllowedOrigins).toEqual(['http://localhost:3083']);
    expect(config.misoLogLevel).toBe('info');
  });

  it('should load environment variables when set', () => {
    process.env.PORT = '3000';
    process.env.NODE_ENV = 'test';
    process.env.MISO_CONTROLLER_URL = 'http://localhost:3110';
    process.env.MISO_CLIENTID = 'test-client';
    process.env.MISO_CLIENTSECRET = 'test-secret';
    process.env.MISO_ALLOWED_ORIGINS = 'http://localhost:3000,http://localhost:3001';
    process.env.MISO_LOG_LEVEL = 'debug';

    const config = loadEnvConfig();

    expect(config.port).toBe(3000);
    expect(config.nodeEnv).toBe('test');
    expect(config.misoControllerUrl).toBe('http://localhost:3110');
    expect(config.misoClientId).toBe('test-client');
    expect(config.misoClientSecret).toBe('test-secret');
    expect(config.misoAllowedOrigins).toEqual(['http://localhost:3000', 'http://localhost:3001']);
    expect(config.misoLogLevel).toBe('debug');
  });

  it('should parse allowed origins with spaces and trim them', () => {
    process.env.MISO_ALLOWED_ORIGINS =
      ' http://localhost:3000 , http://localhost:3001 , http://localhost:3002 ';

    const config = loadEnvConfig();

    expect(config.misoAllowedOrigins).toEqual([
      'http://localhost:3000',
      'http://localhost:3001',
      'http://localhost:3002',
    ]);
  });

  it('should filter out empty origins', () => {
    process.env.MISO_ALLOWED_ORIGINS = 'http://localhost:3000,,http://localhost:3001,  ,';

    const config = loadEnvConfig();

    expect(config.misoAllowedOrigins).toEqual(['http://localhost:3000', 'http://localhost:3001']);
  });

  it('should not throw error in development mode when required vars are missing', () => {
    process.env.NODE_ENV = 'development';
    delete process.env.MISO_CONTROLLER_URL;
    delete process.env.MISO_CLIENTID;
    delete process.env.MISO_CLIENTSECRET;

    expect(() => loadEnvConfig()).not.toThrow();
  });

  it('should throw error in production when MISO_CONTROLLER_URL is missing', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.MISO_CONTROLLER_URL;
    delete process.env.MISO_CLIENTID;
    delete process.env.MISO_CLIENTSECRET;

    expect(() => loadEnvConfig()).toThrow('MISO_CONTROLLER_URL is required in production');
  });

  it('should throw error in production when MISO_CLIENTID is missing', () => {
    process.env.NODE_ENV = 'production';
    process.env.MISO_CONTROLLER_URL = 'http://localhost:3110';
    delete process.env.MISO_CLIENTID;
    delete process.env.MISO_CLIENTSECRET;

    expect(() => loadEnvConfig()).toThrow('MISO_CLIENTID is required in production');
  });

  it('should throw error in production when MISO_CLIENTSECRET is missing', () => {
    process.env.NODE_ENV = 'production';
    process.env.MISO_CONTROLLER_URL = 'http://localhost:3110';
    process.env.MISO_CLIENTID = 'test-client';
    delete process.env.MISO_CLIENTSECRET;

    expect(() => loadEnvConfig()).toThrow('MISO_CLIENTSECRET is required in production');
  });

  it('should not throw error in production when all required vars are present', () => {
    process.env.NODE_ENV = 'production';
    process.env.MISO_CONTROLLER_URL = 'http://localhost:3110';
    process.env.MISO_CLIENTID = 'test-client';
    process.env.MISO_CLIENTSECRET = 'test-secret';

    expect(() => loadEnvConfig()).not.toThrow();
  });
});

describe('managed demo configuration', () => {
  const env = {
    MISO_CONTROLLER_URL: 'https://controller.example/miso',
    MISO_WEB_SERVER_URL: 'https://dev.example/miso',
    MISO_APP_PUBLIC_URL: 'https://dev.example/miso-test/',
    MISO_CLIENTID: 'miso-test-key',
    KEYCLOAK_SERVER_URL: 'https://controller.example/auth',
    KEYCLOAK_REALM: 'miso',
    KEYCLOAK_CLIENT_ID: 'miso-controller',
  };

  it('configures server signing without a secret and publishes only browser settings', () => {
    const { config, browser } = loadManagedDemoConfig({ ...env, MISO_CLIENTSECRET: 'not-used' });
    expect(config).toMatchObject({ clientId: 'miso-test-key', managedIdentity: true });
    expect(config.clientSecret).toBeUndefined();
    expect(browser).toEqual({
      controllerUrl: 'https://dev.example/miso',
      redirectUri: 'https://dev.example/miso-test/',
    });
  });

  it('keeps the controller and issuer paths while normalizing the app callback slash', () => {
    const { browser, config, appBasePath } = loadManagedDemoConfig({
      ...env,
      MISO_APP_PUBLIC_URL: 'https://dev.example/tools/miso-test',
      MISO_WEB_SERVER_URL: undefined,
    });
    expect(appBasePath).toBe('/tools/miso-test');
    expect(browser).toEqual({
      controllerUrl: 'https://controller.example/miso',
      redirectUri: 'https://dev.example/tools/miso-test/',
    });
    expect(config.keycloak?.authServerUrl).toBe('https://controller.example/auth');
  });

  it('refuses a legacy client or an untrusted managed controller URL', () => {
    expect(() => loadManagedDemoConfig({ ...env, MISO_CLIENTID: 'miso-test' })).toThrow(
      'registered key client'
    );
    expect(() =>
      loadManagedDemoConfig({ ...env, MISO_CONTROLLER_URL: 'http://controller.example' })
    ).toThrow('MISO_CONTROLLER_URL must be a trusted URL');
  });
});
