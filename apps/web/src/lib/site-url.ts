export function validateSiteUrl(value: string, production = false) {
  const url = new URL(value);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw new Error(
      "Site URL deve ser uma origem HTTP(S), sem caminho ou credenciais.",
    );
  if (
    production &&
    (url.protocol !== "https:" ||
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
  )
    throw new Error("Configure uma origem pública HTTPS para produção.");
  return url.origin;
}
export function getServerSiteUrl(requestOrigin?: string) {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "");
  if (configured)
    return validateSiteUrl(configured, process.env.NODE_ENV === "production");

  const vercelHost =
    process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  if (vercelHost)
    return validateSiteUrl(
      `https://${vercelHost.replace(/^https?:\/\//, "").replace(/\/$/, "")}`,
      true,
    );

  if (process.env.NODE_ENV === "production")
    throw new Error("Configure NEXT_PUBLIC_SITE_URL para autenticação.");
  return requestOrigin?.replace(/\/$/, "") || "http://localhost:43122";
}

export function getBrowserSiteUrl() {
  return validateSiteUrl(
    process.env.NEXT_PUBLIC_SITE_URL || window.location.origin,
    process.env.NODE_ENV === "production",
  );
}

export function getAuthRedirectUrl() {
  return `${getBrowserSiteUrl()}/auth/callback`;
}
