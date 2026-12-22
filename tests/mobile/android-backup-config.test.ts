import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const mobileRoot = fileURLToPath(new URL('../../apps/mobile/', import.meta.url));
const expoBin = fileURLToPath(new URL('../../node_modules/expo/bin/cli', import.meta.url));

function androidApplication(variables: Record<string, string>) {
  const env = { ...process.env };
  for (const key of ['APP_VARIANT', 'APP_VERSION', 'EXPO_APPLICATION_ID', 'EXPO_LOCAL_HTTP', 'IOS_BUILD_NUMBER']) delete env[key];
  const result = spawnSync(process.execPath, [expoBin, 'config', '--type', 'introspect', '--json'], {
    cwd: mobileRoot,
    env: { ...env, EXPO_NO_DOTENV: '1', EXPO_NO_TELEMETRY: '1', ...variables },
    encoding: 'utf8',
    timeout: 120_000,
  });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout)._internal.modResults.android.manifest.manifest.application[0].$;
}

test('o manifest do Android desliga o backup e barra a transferência direta entre aparelhos, que allowBackup não cobre', () => {
  for (const variables of [{}, { APP_VARIANT: 'production', EXPO_APPLICATION_ID: 'com.example.club.production' }]) {
    const application = androidApplication(variables);
    assert.equal(application['android:allowBackup'], 'false');
    assert.equal(application['android:dataExtractionRules'], '@xml/secure_store_data_extraction_rules');
    assert.equal(application['android:fullBackupContent'], '@xml/secure_store_backup_rules');
  }
});
