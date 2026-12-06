import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  localDevelopment,
  localPreviewBuild,
  localPreviewRefusal,
  loopbackHostHeader,
  previewDeviceHost,
  previewSupabaseUrlAllowed,
} from '../../apps/web/src/lib/local-preview';

const preview = {
  NODE_ENV: 'production',
  LOCAL_PREVIEW_BUILD: '1',
  NEXT_PUBLIC_SUPABASE_URL: 'https://devbox.tail1234.ts.net:8451',
  NEXT_ALLOWED_DEV_ORIGINS: 'devbox.tail1234.ts.net',
};

test('the preview opt-in turns on only when asked, off Vercel, with a local or tailnet Supabase', () => {
  assert.equal(localPreviewBuild(preview), true);
  assert.equal(localPreviewBuild({ ...preview, NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54381' }), true);
  assert.equal(localPreviewBuild({ ...preview, LOCAL_PREVIEW_BUILD: undefined }), false);
  assert.equal(localPreviewBuild({ ...preview, LOCAL_PREVIEW_BUILD: 'true' }), false);
  assert.equal(localPreviewBuild({ ...preview, VERCEL: '1' }), false);
  assert.equal(localPreviewBuild({ ...preview, VERCEL_ENV: 'production' }), false);
  assert.equal(localPreviewBuild({ ...preview, NEXT_PUBLIC_SUPABASE_URL: 'https://abcdefgh.supabase.co' }), false);
  assert.equal(localPreviewBuild({ ...preview, NEXT_PUBLIC_SUPABASE_URL: undefined }), false);
  assert.match(localPreviewRefusal({ ...preview, VERCEL: '1' }) || '', /Vercel/);
  assert.equal(localPreviewRefusal(preview), null);
});

test('only loopback or *.ts.net Supabase URLs count as local', () => {
  for (const url of ['http://127.0.0.1:54381', 'http://localhost:54321', 'http://[::1]:54381', 'https://a.b.ts.net:8451'])
    assert.equal(previewSupabaseUrlAllowed(url), true, url);
  for (const url of [
    'https://abcdefgh.supabase.co',
    'http://a.b.ts.net:8451',
    'https://ts.net',
    'https://evil.ts.net.example.com',
    'https://user:pass@a.b.ts.net',
    'ftp://127.0.0.1',
    'not a url',
    '',
  ])
    assert.equal(previewSupabaseUrlAllowed(url), false, url);
});

test('development and the preview build both enable the local features; production does not', () => {
  assert.equal(localDevelopment({ NODE_ENV: 'development' }), true);
  assert.equal(localDevelopment(preview), true);
  assert.equal(localDevelopment({ NODE_ENV: 'production' }), false);
  assert.equal(localDevelopment({ ...preview, VERCEL: '1' }), false);
});

test('preview device hosts come from NEXT_ALLOWED_DEV_ORIGINS, only while local', () => {
  assert.equal(previewDeviceHost('devbox.tail1234.ts.net:8450', preview), true);
  assert.equal(previewDeviceHost('DEVBOX.tail1234.ts.net', preview), true);
  assert.equal(previewDeviceHost('other.tail1234.ts.net:8450', preview), false);
  assert.equal(previewDeviceHost(null, preview), false);
  assert.equal(previewDeviceHost('devbox.tail1234.ts.net:8450', { ...preview, VERCEL: '1' }), false);
  assert.equal(previewDeviceHost('devbox.tail1234.ts.net', { ...preview, NEXT_ALLOWED_DEV_ORIGINS: '' }), false);
  assert.equal(loopbackHostHeader('127.0.0.1:43130'), true);
  assert.equal(loopbackHostHeader('localhost'), true);
  assert.equal(loopbackHostHeader('devbox.tail1234.ts.net:8450'), false);
  assert.equal(loopbackHostHeader(null), false);
});

test('the exposed demo host counts only over https, only when configured and never for hosted Supabase', () => {
  const demo = { ...preview, NEXT_PUBLIC_SUPABASE_URL: 'https://demo.example.net', NEXT_PUBLIC_LOCAL_PREVIEW_HOST: 'demo.example.net' };
  assert.equal(localPreviewBuild(demo), true);
  assert.equal(localPreviewBuild({ ...demo, NEXT_PUBLIC_LOCAL_PREVIEW_HOST: undefined }), false);
  assert.equal(localPreviewBuild({ ...demo, NEXT_PUBLIC_LOCAL_PREVIEW_HOST: 'other.example.net' }), false);
  assert.equal(localPreviewBuild({ ...demo, NEXT_PUBLIC_SUPABASE_URL: 'http://demo.example.net' }), false);
  assert.equal(localPreviewBuild({ ...demo, VERCEL: '1' }), false);
  assert.equal(previewSupabaseUrlAllowed('https://abcdefgh.supabase.co', 'abcdefgh.supabase.co'), false);
});
