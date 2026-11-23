import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { getServerSiteUrl } from "@/lib/site-url";
import { authRedirectTarget } from "@/lib/redirects";

const EMAIL_LINK_TYPES = new Set<EmailOtpType>([
  "signup",
  "email",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
]);

function defaultTarget(type: string | null) {
  return type === "recovery" || type === "email_change"
    ? "/conta/seguranca"
    : "/clubes";
}

function withParam(path: string, name: string, value: string) {
  const url = new URL(path, "https://clube.invalid");
  url.searchParams.set(name, value);
  return url.pathname + url.search + url.hash;
}

/**
 * Completes every e-mail and OAuth link.
 *
 * - `token_hash` + `type` (e-mail templates, see infra/local-supabase/supabase/templates): verified
 *   here with `verifyOtp`, so the link works in any browser or device. The PKCE `code` flow cannot,
 *   because its code verifier lives in a cookie of the browser that asked for the e-mail.
 * - `code`: OAuth, and e-mails still sent with Supabase's default `{{ .ConfirmationURL }}`.
 * - `error_code` / `message`: what Supabase appends when its own verify endpoint redirects here.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const params = url.searchParams;
  const siteUrl = getServerSiteUrl(url.origin);
  const type = params.get("type");
  const next = authRedirectTarget(
    params.get("next"),
    siteUrl,
    defaultTarget(type),
  );
  const redirect = (path: string) => NextResponse.redirect(`${siteUrl}${path}`);
  const fail = (reason: string) =>
    redirect(
      `/auth/auth-code-error?${new URLSearchParams({
        reason,
        ...(type && EMAIL_LINK_TYPES.has(type) ? { type } : {}),
      })}`,
    );

  const tokenHash = params.get("token_hash");
  if (tokenHash) {
    if (!type || !EMAIL_LINK_TYPES.has(type)) return fail("invalid_link");
    const supabase = await createClient();
    const { data, error } = await supabase.auth.verifyOtp({
      type: type as EmailOtpType,
      token_hash: tokenHash,
    });
    if (error) return fail(error.code || "invalid_link");
    if (type === "recovery") return redirect(withParam(next, "senha", "nova"));
    if (type === "email_change")
      // With double confirmation, the first of the two links verifies without a session.
      return redirect(
        withParam(next, "email", data.session ? "confirmado" : "pendente"),
      );
    return redirect(next);
  }

  const code = params.get("code");
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return redirect(next);
    return fail(
      error.code === "pkce_code_verifier_not_found"
        ? "other_device"
        : error.code || "invalid_link",
    );
  }

  const errorCode = params.get("error_code") || params.get("error");
  if (errorCode) return fail(errorCode);
  // Supabase's verify endpoint reports the first half of a double e-mail change this way.
  if (params.get("message"))
    return redirect(withParam(next, "email", "pendente"));
  return fail("invalid_link");
}
