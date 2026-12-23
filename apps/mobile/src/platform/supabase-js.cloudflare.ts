import type * as sdk from '@supabase/supabase-js';

export const createClient: typeof sdk.createClient = () => {
  throw new Error('The Supabase SDK is not part of a Cloudflare build');
};
