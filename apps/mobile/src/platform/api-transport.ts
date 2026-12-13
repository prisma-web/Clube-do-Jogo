import { createMobileApiTransport } from './api';
import { getMobileCf } from './cf';
import { getMobileSupabaseClient } from './supabase';

export type MobileApiTransport = ReturnType<typeof createMobileApiTransport>;

let mobileTransport: MobileApiTransport | undefined;

export function getMobileApiTransport(): MobileApiTransport {
  mobileTransport ||= createMobileApiTransport(getMobileCf()?.auth ?? getMobileSupabaseClient());
  return mobileTransport;
}
