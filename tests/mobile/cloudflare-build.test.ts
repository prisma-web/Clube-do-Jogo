import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cloudflareBackend } from '@clube-do-jogo/domain';
import { targetsCloudflare } from '../../apps/mobile/cloudflare-build';

const api = 'https://api.example.com';
const data = 'https://data.example.com/rest/v1';

test('a release leaves the Supabase SDK out only when the app chooses Cloudflare', () => {
  assert.equal(targetsCloudflare({ EXPO_PUBLIC_CF_API_URL: api, EXPO_PUBLIC_NEON_DATA_API_URL: `${data}/` }), true);
  const pairs = [
    [undefined, undefined], [api, undefined], ['', data], ['http://api.example.com', data], [api, 'http://data.example.com/rest/v1'],
    [api, 'https://data.example.com'], ['api.example.com', data], ['https://', data], [` ${api} `, data], [api, data],
    [`${api}?key=1`, data], ['https://user:pass@api.example.com', data], [api, `${data}#x`], [api, `https://data.example.com/?path=/rest/v1`],
  ];
  for (const [apiUrl, dataUrl] of pairs) {
    const stubbed = targetsCloudflare({ EXPO_PUBLIC_CF_API_URL: apiUrl, EXPO_PUBLIC_NEON_DATA_API_URL: dataUrl });
    assert.ok(!stubbed || cloudflareBackend(apiUrl, dataUrl), `${apiUrl} + ${dataUrl}`);
  }
});
