import { createCfRequest } from '@clube-do-jogo/data';
import { createMobileApiTransport } from './api';
import { getMobileCf } from './cf';
import { createNativePushApi, type NativePushApi } from './push-api';
import { getMobileSupabaseClient } from './supabase';

export type MobileApiTransport = ReturnType<typeof createMobileApiTransport>;

let mobileTransport: MobileApiTransport | undefined;

export function getMobileApiTransport(): MobileApiTransport {
  mobileTransport ||= createMobileApiTransport(getMobileCf()?.auth ?? getMobileSupabaseClient());
  return mobileTransport;
}

export function getMobilePushApi(): NativePushApi {
  const cf = getMobileCf();
  if (!cf) return createNativePushApi(getMobileApiTransport());
  return createNativePushApi({ request: createCfRequest({ apiUrl: cf.backend.apiUrl, auth: cf.auth }) }, '/v1/push/native-installations');
}
