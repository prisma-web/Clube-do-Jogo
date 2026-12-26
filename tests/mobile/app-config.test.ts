import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const mobileRoot = fileURLToPath(new URL('../../apps/mobile/', import.meta.url));
const expoBin = fileURLToPath(new URL('../../node_modules/expo/bin/cli', import.meta.url));

const mobileRequire = createRequire(new URL('../../apps/mobile/package.json', import.meta.url));
const { getConfig } = createRequire(mobileRequire.resolve('expo/package.json'))('@expo/config') as typeof import('expo/config');
const appConfig = mobileRequire.resolve('./app.config.ts');

const CONFIG_VARIABLES = ['APP_VARIANT', 'APP_VERSION', 'EAS_BUILD_PROFILE', 'EXPO_APPLICATION_ID', 'EXPO_EAS_PROJECT_ID', 'EXPO_LOCAL_HTTP', 'EXPO_PRODUCT_UPDATES_RELEASES_URL', 'EXPO_PROJECT_ID', 'GOOGLE_SERVICES_JSON', 'EXPO_PUBLIC_SITE_URL', 'IOS_BUILD_NUMBER'];

function configEnv(variables: Record<string, string>) {
  const env = { ...process.env };
  for (const key of CONFIG_VARIABLES) delete env[key];
  return { ...env, EXPO_NO_DOTENV: '1', EXPO_NO_TELEMETRY: '1', ...variables };
}

function readConfig(variables: Record<string, string> = {}) {
  const inherited = process.env;
  process.env = configEnv(variables);
  delete mobileRequire.cache[appConfig];
  try {
    const { exp } = getConfig(mobileRoot, { skipSDKVersionRequirement: true, isPublicConfig: true });
    return { status: 0, stdout: JSON.stringify(exp), stderr: '' };
  } catch (error) {
    return { status: 1, stdout: '', stderr: String(error) };
  } finally {
    process.env = inherited;
  }
}

function readConfigFromCli(variables: Record<string, string> = {}) {
  return spawnSync(process.execPath, [expoBin, 'config', '--type', 'public', '--json'], {
    cwd: mobileRoot,
    env: configEnv(variables),
    encoding: 'utf8',
    timeout: 30_000,
  });
}

test('a leitura direta dá o mesmo resultado que `expo config`, com e sem erro', () => {
  const variables = { APP_VARIANT: 'production', EXPO_APPLICATION_ID: 'com.example.club', APP_VERSION: '1.2.3' };
  const cli = readConfigFromCli(variables);
  assert.equal(cli.status, 0, cli.stderr);
  assert.equal(JSON.parse(cli.stdout).version, '1.2.3');
  assert.deepEqual(JSON.parse(readConfig(variables).stdout), JSON.parse(cli.stdout));

  const refused = readConfigFromCli({ APP_VARIANT: 'staging' });
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /APP_VARIANT deve ser/);
});

test('build local tem identidade própria, para instalar ao lado do app de produção, e usa somente o bundle embarcado', () => {
  const result = readConfig();
  assert.equal(result.status, 0, result.stderr);
  const config = JSON.parse(result.stdout);
  assert.equal(config.android.package, 'com.clubedojogo.mobile.next');
  assert.equal(config.ios.bundleIdentifier, 'com.clubedojogo.mobile.next');
  assert.equal(config.name, 'Clube do Jogo Next');
  assert.equal(config.scheme, 'clubedojogo-next');
  assert.equal(config.updates.enabled, false);
  assert.equal(config.updates.url, undefined);
  assert.deepEqual(config.runtimeVersion, { policy: 'fingerprint' });
});

test('associated domain aceita só host https sem porta e cai no domínio de produção nos outros casos', () => {
  const production = ['webcredentials:clube-do-jogo-coral.vercel.app'];
  const cases: Array<[string | undefined, string[]]> = [
    [undefined, production],
    ['https://staging.example.com', ['webcredentials:staging.example.com']],
    ['http://localhost:3000', production],
    ['http://staging.example.com', production],
    ['https://example.com:8443', production],
    ['not-a-url', production],
    ['https://localhost', production],
  ];
  for (const [siteUrl, expected] of cases) {
    const result = readConfig(siteUrl === undefined ? {} : { EXPO_PUBLIC_SITE_URL: siteUrl });
    assert.equal(result.status, 0, `${siteUrl}: ${result.stderr}`);
    const config = JSON.parse(result.stdout);
    assert.deepEqual(config.ios.associatedDomains, expected, `EXPO_PUBLIC_SITE_URL=${siteUrl}`);
  }
});

test('preview e produção geram configuração sem projeto EAS e usam somente o bundle embarcado', () => {
  for (const variant of ['preview', 'production']) {
    const result = readConfig({
      APP_VARIANT: variant,
      EXPO_APPLICATION_ID: `com.example.club.${variant}`,
    });
    assert.equal(result.status, 0, result.stderr);
    const config = JSON.parse(result.stdout);
    assert.equal(config.android.package, `com.example.club.${variant}`);
    assert.equal(config.ios.bundleIdentifier, `com.example.club.${variant}`);
    assert.equal(config.name, 'Clube do Jogo');
    assert.equal(config.scheme, 'clubedojogo');
    assert.equal(config.updates.enabled, false);
    assert.equal(config.updates.url, undefined);
    assert.equal(config.extra?.eas, undefined);
  }
});

test('configuração EAS herdada não altera variante nem adiciona serviços remotos', () => {
  const result = readConfig({ EAS_BUILD_PROFILE: 'production', EXPO_EAS_PROJECT_ID: 'unused' });
  assert.equal(result.status, 0, result.stderr);
  const config = JSON.parse(result.stdout);
  assert.equal(config.android.package, 'com.clubedojogo.mobile.next');
  assert.equal(config.updates.enabled, false);
  assert.equal(config.updates.url, undefined);
  assert.equal(config.extra?.eas, undefined);
});

test('produção não herda identificação local quando falta configuração de distribuição', () => {
  const result = readConfig({ APP_VARIANT: 'production' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Defina EXPO_APPLICATION_ID/);
});

test('variante desconhecida é rejeitada antes de gerar o projeto nativo', () => {
  const result = readConfig({ APP_VARIANT: 'staging' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /APP_VARIANT deve ser/);
});

test('HTTP local exige opt-in de desenvolvimento e não entra em preview', () => {
  const local = readConfig({ EXPO_LOCAL_HTTP: '1' });
  assert.equal(local.status, 0, local.stderr);
  const config = JSON.parse(local.stdout);
  const properties = config.plugins.find((plugin: unknown) => Array.isArray(plugin) && plugin[0] === 'expo-build-properties');
  assert.equal(properties[1].android.usesCleartextTraffic, true);
  const preview = readConfig({
    APP_VARIANT: 'preview',
    EXPO_APPLICATION_ID: 'com.example.club.preview',
    EXPO_LOCAL_HTTP: '1',
  });
  assert.notEqual(preview.status, 0);
  assert.match(preview.stderr, /EXPO_LOCAL_HTTP só pode ser usado/);
});

function readDistributedConfig(variant: string, variables: Record<string, string> = {}) {
  return readConfig({ APP_VARIANT: variant, EXPO_APPLICATION_ID: `com.example.club.${variant}`, ...variables });
}

test('versão vem de APP_VERSION e o versionCode do Android deriva dela', () => {
  const fallback = readConfig();
  assert.equal(fallback.status, 0, fallback.stderr);
  assert.equal(JSON.parse(fallback.stdout).version, '0.1.0');
  assert.equal(JSON.parse(fallback.stdout).android.versionCode, 100);

  const cases: Array<[string, number]> = [['1.2.3', 10203], ['0.10.0', 1000], ['2.0.99', 20099], ['10.99.99', 109999]];
  for (const [version, versionCode] of cases) {
    const result = readDistributedConfig('production', { APP_VERSION: version });
    assert.equal(result.status, 0, `${version}: ${result.stderr}`);
    const config = JSON.parse(result.stdout);
    assert.equal(config.version, version);
    assert.equal(config.android.versionCode, versionCode, `APP_VERSION=${version}`);
    assert.equal(config.ios.buildNumber, '1');
  }
});

test('build number do iOS vem de IOS_BUILD_NUMBER e não mexe no Android', () => {
  const injected = readDistributedConfig('production', { APP_VERSION: '1.2.3', IOS_BUILD_NUMBER: '42' });
  assert.equal(injected.status, 0, injected.stderr);
  const config = JSON.parse(injected.stdout);
  assert.equal(config.ios.buildNumber, '42');
  assert.equal(config.android.versionCode, 10203);

  for (const buildNumber of ['0', '-1', '1.2', 'abc', '007']) {
    const result = readConfig({ IOS_BUILD_NUMBER: buildNumber });
    assert.notEqual(result.status, 0, `aceitou IOS_BUILD_NUMBER=${buildNumber}`);
    assert.match(result.stderr, /IOS_BUILD_NUMBER/);
  }
});

test('builds distribuídos recusam APP_VERSION fora de X.Y.Z com minor e patch abaixo de 100', () => {
  for (const version of ['1.2', 'v1.2.3', '1.2.3-beta', '1.100.0', '1.2.100', '01.2.3', 'abc']) {
    for (const variant of ['preview', 'production']) {
      const result = readDistributedConfig(variant, { APP_VERSION: version });
      assert.notEqual(result.status, 0, `${variant} aceitou APP_VERSION=${version}`);
      assert.match(result.stderr, /APP_VERSION/);
    }
  }
});

test('desenvolvimento com APP_VERSION mal formada volta para a versão padrão', () => {
  const result = readConfig({ APP_VERSION: 'v1.2' });
  assert.equal(result.status, 0, result.stderr);
  const config = JSON.parse(result.stdout);
  assert.equal(config.version, '0.1.0');
  assert.equal(config.android.versionCode, 100);
});

test('só a produção checa atualização do APK e pede permissão para instalar pacotes', () => {
  const production = readDistributedConfig('production');
  assert.equal(production.status, 0, production.stderr);
  const config = JSON.parse(production.stdout);
  assert.deepEqual(config.extra?.apkUpdates, { repo: 'prisma-web/Clube-do-Jogo' });
  assert.ok(config.android.permissions?.includes('android.permission.REQUEST_INSTALL_PACKAGES'));

  for (const result of [readConfig(), readDistributedConfig('preview')]) {
    assert.equal(result.status, 0, result.stderr);
    const other = JSON.parse(result.stdout);
    assert.equal(other.extra?.apkUpdates, undefined);
    assert.ok(!(other.android.permissions ?? []).includes('android.permission.REQUEST_INSTALL_PACKAGES'));
  }
});

test('só um build de desenvolvimento aceita outro endereço para as Novidades, para testar com arquivos locais', () => {
  const releases = 'http://127.0.0.1:8787/releases';
  const development = readConfig({ EXPO_PRODUCT_UPDATES_RELEASES_URL: releases });
  assert.equal(development.status, 0, development.stderr);
  assert.deepEqual(JSON.parse(development.stdout).extra?.productUpdates, { releases });

  const production = readDistributedConfig('production', { EXPO_PRODUCT_UPDATES_RELEASES_URL: releases });
  assert.equal(production.status, 0, production.stderr);
  const config = JSON.parse(production.stdout);
  assert.equal(config.extra?.productUpdates, undefined);
  assert.deepEqual(config.extra?.apkUpdates, { repo: 'prisma-web/Clube-do-Jogo' });

  const plain = readConfig();
  assert.equal(plain.status, 0, plain.stderr);
  assert.equal(JSON.parse(plain.stdout).extra?.productUpdates, undefined);
});

function readIntrospectedInfoPlist(variables: Record<string, string>) {
  const result = readIntrospected(variables);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout).ios?.infoPlist ?? {};
}

function readIntrospected(variables: Record<string, string>) {
  const env = { ...process.env };
  for (const key of ['APP_VARIANT', 'EXPO_APPLICATION_ID', 'EXPO_LOCAL_HTTP', 'EXPO_PROJECT_ID', 'GOOGLE_SERVICES_JSON', 'IOS_BUILD_NUMBER']) delete env[key];
  return spawnSync(process.execPath, [expoBin, 'config', '--type', 'introspect', '--json'], {
    cwd: mobileRoot,
    env: { ...env, EXPO_NO_DOTENV: '1', EXPO_NO_TELEMETRY: '1', ...variables },
    encoding: 'utf8',
    timeout: 120_000,
  });
}

function readIntrospectedSchemes(variables: Record<string, string>) {
  const urlTypes: Array<{ CFBundleURLSchemes?: string[] }> = readIntrospectedInfoPlist(variables).CFBundleURLTypes ?? [];
  return urlTypes.flatMap(type => type.CFBundleURLSchemes ?? []);
}

test('o Info.plist de produção leva o build number injetado e dispensa a pergunta de criptografia do TestFlight', () => {
  const infoPlist = readIntrospectedInfoPlist({ APP_VARIANT: 'production', EXPO_APPLICATION_ID: 'com.example.club.production', APP_VERSION: '1.2.3', IOS_BUILD_NUMBER: '42' });
  assert.equal(infoPlist.CFBundleShortVersionString, '1.2.3');
  assert.equal(infoPlist.CFBundleVersion, '42');
  assert.equal(infoPlist.ITSAppUsesNonExemptEncryption, false);
});

test('o esquema exp+ do dev client só existe na variante development', () => {
  assert.ok(readIntrospectedSchemes({}).includes('exp+clube-do-jogo'));
  for (const variant of ['preview', 'production']) {
    const schemes = readIntrospectedSchemes({ APP_VARIANT: variant, EXPO_APPLICATION_ID: `com.example.club.${variant}` });
    assert.ok(schemes.includes('clubedojogo'), `${variant} mantém o esquema do app: ${schemes.join(',')}`);
    assert.ok(!schemes.some(scheme => scheme.startsWith('exp+')), `${variant} vazou esquema do dev client: ${schemes.join(',')}`);
  }
});

const PROJECT_ID = '0f4b6a52-3c1e-4d8a-9b7f-2a6c1e5d9f30';

test('EXPO_PROJECT_ID vira o projectId do EAS que o app usa para pedir o token de push', () => {
  const result = readConfig({ EXPO_PROJECT_ID: PROJECT_ID });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).extra?.eas, { projectId: PROJECT_ID });

  const production = readConfig({ APP_VARIANT: 'production', EXPO_APPLICATION_ID: 'com.example.club', EXPO_PROJECT_ID: PROJECT_ID });
  assert.equal(production.status, 0, production.stderr);
  const config = JSON.parse(production.stdout);
  assert.deepEqual(config.extra?.eas, { projectId: PROJECT_ID });
  assert.deepEqual(config.extra?.apkUpdates, { repo: 'prisma-web/Clube-do-Jogo' });
});

test('EXPO_PROJECT_ID sai em minúsculas, como o Worker compara', () => {
  const result = readConfig({ EXPO_PROJECT_ID: ` ${PROJECT_ID.toUpperCase()}\n` });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).extra?.eas, { projectId: PROJECT_ID });
});

test('EXPO_PROJECT_ID que não é UUID é rejeitado', () => {
  const result = readConfig({ EXPO_PROJECT_ID: 'clube-do-jogo' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /EXPO_PROJECT_ID deve ser o UUID/);
});

test('GOOGLE_SERVICES_JSON liga o Firebase do Android e precisa apontar para um arquivo', () => {
  const file = fileURLToPath(new URL('./fixtures/google-services.json', import.meta.url));
  const result = readConfig({ GOOGLE_SERVICES_JSON: file });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).android.googleServicesFile, file);

  assert.equal(JSON.parse(readConfig().stdout).android.googleServicesFile, undefined);

  const missing = readConfig({ GOOGLE_SERVICES_JSON: '/nonexistent/google-services.json' });
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /GOOGLE_SERVICES_JSON aponta para um arquivo que não existe/);
});

test('builds distribuídos pedem o APNs de produção; o de desenvolvimento fica com o sandbox', () => {
  const entitlements = (variables: Record<string, string>) => {
    const result = readIntrospected(variables);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout).ios?.entitlements ?? {};
  };
  assert.equal(entitlements({})['aps-environment'], 'development');
  for (const variant of ['preview', 'production']) {
    assert.equal(entitlements({ APP_VARIANT: variant, EXPO_APPLICATION_ID: `com.example.club.${variant}` })['aps-environment'], 'production', variant);
  }
});
