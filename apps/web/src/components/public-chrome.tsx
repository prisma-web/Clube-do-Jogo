"use client";

import NextLink from "next/link";
import { usePathname } from "next/navigation";
import Link from "@/components/app-link";
import { tabPrefetch } from "@/lib/link-prefetch";
import { Rail } from "@/components/shell/rail";
import { BrandMark } from "@/components/ui/auth-frame";
import { ButtonLink } from "@/components/ui/button";
import { useDesktop } from "@/hooks/use-desktop";
import { signInHref } from "@/lib/redirects";
import { cn } from "@/lib/utils";

export function isPublicBrowsePath(pathname: string) {
  return (
    /^\/perfil\/[^/]+(?:\/(?:seguidores|seguindo|diario|resenhas|listas))?$/.test(pathname) ||
    /^\/(?:listas|novidades)\/[^/]+$/.test(pathname) ||
    pathname === "/inicio" ||
    pathname === "/sobre" ||
    pathname === "/jogos" ||
    /^\/jogos\/[^/]+$/.test(pathname)
  );
}

const publicLinks = [
  { href: "/inicio", label: "Início" },
  { href: "/jogos", label: "Buscar" },
];

const footerLinks = [
  { href: "/sobre", label: "Sobre" },
  { href: "/legal/privacidade", label: "Privacidade" },
  { href: "/legal/termos", label: "Termos" },
  { href: "/legal/comunidade", label: "Comunidade" },
];

function PublicFooter() {
  const desktop = useDesktop();
  return (
    <footer className={cn("boot-visitor page-wide mt-14 flex flex-wrap items-center gap-x-5 pt-3 text-footnote text-label-2 hairline-t", !desktop && "min-[900px]:invisible")}>
      {footerLinks.map(({ href, label }) => (
        <Link key={href} prefetch={false} scroll={false} href={href} className="inline-flex min-h-11 items-center hover:text-label">
          {label}
        </Link>
      ))}
    </footer>
  );
}

export function PublicChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const signIn = signInHref(pathname);
  return (
    <div className="theme-shell relative isolate min-h-svh text-label">
      <div className="theme-pattern pointer-events-none fixed inset-0 z-0" aria-hidden="true" />
      <Rail member={false} signInHref={signIn} />
      <header className="boot-member shell-topbar sticky top-0 z-40 pt-[env(safe-area-inset-top)] min-[900px]:hidden">
        <div className="flex h-14 items-center pl-4 pr-3">
          <span className="font-display block truncate text-title3 text-label">{publicLinks.find(({ href }) => href === pathname)?.label}</span>
        </div>
      </header>
      <header className="boot-visitor glass sticky top-0 z-40 border-b border-separator pt-[env(safe-area-inset-top)] min-[900px]:hidden">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4 sm:px-8">
          <NextLink prefetch={false} scroll={false} href="/inicio" aria-label="Clube do Jogo" className="flex min-w-0 items-center gap-2.5">
            <BrandMark className="size-8" />
            <strong className="font-display hidden truncate text-headline sm:block">Clube do Jogo</strong>
          </NextLink>
          <nav aria-label="Navegação pública" className="ml-auto flex shrink-0 items-center gap-1">
            {publicLinks.map(({ href, label }) => (
              <NextLink scroll={false}
                key={href}
                prefetch={tabPrefetch(href, pathname)}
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
      <main className="relative z-10 mx-auto w-full max-w-5xl px-[var(--page-x)] pb-10 pt-3 [--page-header-top:calc(3.5rem+env(safe-area-inset-top))] min-[900px]:ml-[var(--sidebar-w)] min-[900px]:w-[calc(100%-var(--sidebar-w))] min-[900px]:max-w-none min-[900px]:pt-[var(--page-top)]">
        <div className="boot-content">{children}</div>
        <PublicFooter />
      </main>
    </div>
  );
}
