"use client";

import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { BrandMark } from "@/components/ui/auth-frame";
import { ButtonLink } from "@/components/ui/button";

export function isPublicBrowsePath(pathname: string) {
  return (
    /^\/perfil\/[^/]+(?:\/(?:seguidores|seguindo|diario|resenhas|listas))?$/.test(pathname) ||
    /^\/(?:listas|novidades)\/[^/]+$/.test(pathname) ||
    pathname === "/inicio" ||
    pathname === "/jogos" ||
    /^\/jogos\/[^/]+$/.test(pathname)
  );
}

export function signInHref(path: string) {
  return `/entrar?next=${encodeURIComponent(path)}`;
}

export function useSignInHref() {
  return signInHref(usePathname());
}

const publicLinks = [
  { href: "/inicio", label: "Início" },
  { href: "/jogos", label: "Buscar" },
];

export function PublicChrome({ children }: { children: React.ReactNode }) {
  const signIn = useSignInHref();
  return (
    <div className="theme-shell relative isolate min-h-svh text-label">
      <div className="theme-pattern pointer-events-none fixed inset-0 z-0" aria-hidden="true" />
      <header className="glass sticky top-0 z-40 border-b border-separator pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4 sm:px-8">
          <NextLink scroll={false} href="/" aria-label="Clube do Jogo" className="flex min-w-0 items-center gap-2.5">
            <BrandMark className="size-8 rounded-[calc(var(--r-control)-2px)]" />
            <strong className="font-display hidden truncate text-headline sm:block">Clube do Jogo</strong>
          </NextLink>
          <nav aria-label="Navegação pública" className="ml-auto flex shrink-0 items-center gap-1">
            {publicLinks.map(({ href, label }) => (
              <NextLink scroll={false}
                key={href}
                href={href}
                className="hit rounded-button px-3 py-2 text-subhead font-medium text-label-2 hover:text-label"
              >
                {label}
              </NextLink>
            ))}
            <ButtonLink href={signIn} size="sm">
              Entrar
            </ButtonLink>
          </nav>
        </div>
      </header>
      <main className="relative z-10 mx-auto w-full max-w-5xl px-4 pb-16 pt-3 [--page-header-top:calc(3.5rem+env(safe-area-inset-top))] sm:px-8 min-[900px]:pt-6">{children}</main>
    </div>
  );
}
