"use client";

import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { BrandMark } from "@/components/ui/auth-frame";
import { ButtonLink } from "@/components/ui/button";

/**
 * What anyone may read without an account (docs/public-profiles.md): people's profiles and their
 * pages, lists, and the catalog (Explorar and the game pages). Clubs, the diary, notes, the account
 * and everything that writes stay behind the sign-in. `/jogos/<id>/anotacoes` is personal.
 */
export function isPublicBrowsePath(pathname: string) {
  return (
    /^\/perfil\/[^/]+(?:\/(?:seguidores|seguindo|diario|listas))?$/.test(pathname) ||
    /^\/listas\/[^/]+$/.test(pathname) ||
    pathname === "/jogos" ||
    /^\/jogos\/[^/]+$/.test(pathname)
  );
}

/** Sign in, then come back here: `/entrar?next=<this page>`. */
export function signInHref(path: string) {
  return `/entrar?next=${encodeURIComponent(path)}`;
}

/** The sign-in address for the page on screen (its path; URL state such as an open sheet is dropped). */
export function useSignInHref() {
  return signInHref(usePathname());
}

/**
 * The frame of a public page read without an account: the brand (to the landing page), Explorar
 * and "Entrar" in a slim top bar, then the page in the same column as inside the app. No tab bar
 * or sidebar: those lead to clubs and personal screens, which need an account.
 */
export function PublicChrome({ children }: { children: React.ReactNode }) {
  const signIn = useSignInHref();
  return (
    <div className="theme-shell relative isolate min-h-svh text-label">
      <div className="theme-pattern pointer-events-none fixed inset-0 z-0" aria-hidden="true" />
      <header className="glass sticky top-0 z-40 border-b border-separator pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4 sm:px-8">
          <NextLink href="/" className="flex min-w-0 items-center gap-2.5">
            <BrandMark className="size-8 rounded-[calc(var(--r-control)-2px)]" />
            <strong className="font-display truncate text-headline">Clube do Jogo</strong>
          </NextLink>
          <nav aria-label="Navegação pública" className="ml-auto flex shrink-0 items-center gap-1">
            <NextLink href="/jogos" className="hit rounded-button px-3 py-2 text-subhead font-medium text-label-2 hover:text-label">
              Explorar
            </NextLink>
            <ButtonLink href={signIn} size="sm">
              Entrar
            </ButtonLink>
          </nav>
        </div>
      </header>
      <main className="relative z-10 mx-auto w-full max-w-5xl px-4 pb-16 pt-3 sm:px-8 sm:pt-6">{children}</main>
    </div>
  );
}
