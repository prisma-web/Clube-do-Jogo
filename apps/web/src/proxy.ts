import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { rateLimit } from "@/lib/rate-limit";
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const db = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "placeholder-key",
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(values) {
          values.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          values.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );
  if (["/ranking", "/jogo-do-mes", "/admin"].includes(request.nextUrl.pathname))
    return NextResponse.redirect(new URL("/clubes", request.url));
  if (
    !["GET", "HEAD", "OPTIONS"].includes(request.method) &&
    request.nextUrl.pathname !== "/api/billing/webhook"
  ) {
    const origin = request.headers.get("origin");
    const site = process.env.NEXT_PUBLIC_SITE_URL;
    if (origin && origin !== request.nextUrl.origin && origin !== site)
      return NextResponse.json({ error: "Origem inválida." }, { status: 403 });
  }
  const path = request.nextUrl.pathname;
  const isApi = path.startsWith("/api/");
  if (
    isApi &&
    path !== "/api/health" &&
    path !== "/api/billing/webhook" &&
    !(path.startsWith("/api/invites/") && request.method === "GET")
  ) {
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user)
      return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
    const { data: assured, error: sessionError } =
      await db.rpc("session_assured");
    if (sessionError || !assured)
      return NextResponse.json(
        {
          error:
            "Sua sessão expirou ou precisa de verificação. Entre novamente.",
        },
        { status: 403 },
      );
    const { data: aal, error } =
      await db.auth.mfa.getAuthenticatorAssuranceLevel();
    if (error || (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2"))
      return NextResponse.json(
        { error: "Verifique seu autenticador." },
        { status: 403 },
      );
    const bucket = path.includes("billing")
      ? "checkout"
      : path.includes("invites")
        ? "invite"
        : path.includes("push")
          ? "push"
          : "catalog";
    if (!(await rateLimit(db, bucket)))
      return NextResponse.json(
        { error: "Muitas solicitações. Tente novamente em um minuto." },
        { status: 429, headers: { "Retry-After": "60" } },
      );
  }
  if (!isApi && process.env.NEXT_PUBLIC_SUPABASE_URL) {
    const {
      data: { user },
    } = await db.auth.getUser();
    if (user && path !== "/verificar" && !path.startsWith("/auth/")) {
      const { data } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
      if (data?.nextLevel === "aal2" && data.currentLevel !== "aal2") {
        const redirect = NextResponse.redirect(
          new URL(
            `/verificar?next=${encodeURIComponent(path + request.nextUrl.search)}`,
            request.url,
          ),
        );
        response.cookies
          .getAll()
          .forEach((cookie) => redirect.cookies.set(cookie));
        return redirect;
      }
    }
  }
  return response;
}
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|webp|js|json|html)$).*)",
  ],
};
