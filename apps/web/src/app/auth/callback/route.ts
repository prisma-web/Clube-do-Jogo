// OAuth providers and e-mails sent with `redirectTo: /auth/callback?next=…` land here; the e-mail
// templates link to /auth/confirm. Both share one handler (code, token_hash and Supabase errors).
export { GET } from "../confirm/route";
