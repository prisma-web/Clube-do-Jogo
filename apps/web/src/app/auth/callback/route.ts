import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getServerSiteUrl } from "@/lib/site-url";
import { safeNext } from "@/lib/redirects";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  // Se "next" for informado, redireciona para lá após o login
  const next = safeNext(searchParams.get("next"));
  const siteUrl = getServerSiteUrl(origin);

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${siteUrl}${next}`);
    }
  }

  // Redireciona para uma página de erro caso falhe
  return NextResponse.redirect(`${siteUrl}/auth/auth-code-error`);
}
