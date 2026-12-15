import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { authLinkDefaultTarget, authLinkFailureReason, isEmailLinkType } from "@clube-do-jogo/domain";
import { cfBackend } from "@/lib/cf-backend";
import { createClient } from "@/lib/supabase/server";
import { getServerSiteUrl } from "@/lib/site-url";
import { authRedirectTarget } from "@/lib/redirects";

function withParam(path: string, name: string, value: string) {
  const url = new URL(path, "https://clube.invalid");
  url.searchParams.set(name, value);
  return url.pathname + url.search + url.hash;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const params = url.searchParams;
  const siteUrl = getServerSiteUrl(url.origin);
  const type = params.get("type");
  const next = authRedirectTarget(
    params.get("next"),
    siteUrl,
    authLinkDefaultTarget(type),
  );
  const redirect = (path: string) => NextResponse.redirect(`${siteUrl}${path}`);
  const fail = (reason: string) =>
    redirect(
      `/auth/auth-code-error?${new URLSearchParams({
        reason,
        ...(isEmailLinkType(type) ? { type } : {}),
      })}`,
    );

  const tokenHash = params.get("token_hash");
  const code = params.get("code");
  if (cfBackend && (tokenHash || code)) return fail("invalid_link");
  if (tokenHash) {
    if (!isEmailLinkType(type)) return fail("invalid_link");
    const supabase = await createClient();
    const { data, error } = await supabase.auth.verifyOtp({
      type: type satisfies EmailOtpType,
      token_hash: tokenHash,
    });
    if (error) return fail(error.code || "invalid_link");
    if (type === "recovery") return redirect(withParam(next, "senha", "nova"));
    if (type === "email_change")
      return redirect(
        withParam(next, "email", data.session ? "confirmado" : "pendente"),
      );
    return redirect(next);
  }

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return redirect(next);
    return fail(authLinkFailureReason(error.code));
  }

  const errorCode = params.get("error_code") || params.get("error");
  if (errorCode) return fail(errorCode);
  if (params.get("message"))
    return redirect(withParam(next, "email", "pendente"));
  return fail("invalid_link");
}
