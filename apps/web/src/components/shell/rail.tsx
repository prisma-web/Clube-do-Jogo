"use client";

import { useEffect } from "react";
import dynamic from "next/dynamic";
import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { House, Info, LibraryBig, Search } from "lucide-react";
import { useTabRetap } from "@/components/tab-menus";
import { BrandMark } from "@/components/ui/auth-frame";
import { ButtonLink } from "@/components/ui/button";
import { useDesktop } from "@/hooks/use-desktop";
import { useNav } from "@/hooks/use-nav-target";
import { keepLoading } from "@/lib/keep-loading";
import { sectionOf, type Section } from "@/lib/sections";
import { isSearchShortcut } from "@/lib/search-shortcut";
import { RailClubsSkeleton, RailDivider } from "./rail-clubs-skeleton";
import { RailLink } from "./rail-link";

const RailClubs = dynamic(keepLoading(() => import("./rail-member").then((module) => module.RailClubs)), {
  ssr: false,
  loading: () => (
    <>
      <RailDivider />
      <RailClubsSkeleton />
    </>
  ),
});
const RailAccount = dynamic(keepLoading(() => import("./rail-member").then((module) => module.RailAccount)), { ssr: false });

function useSearchShortcut() {
  const nav = useNav();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isSearchShortcut(event)) return;
      event.preventDefault();
      nav.push("/jogos?buscar=1");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [nav]);
}

type RailMenus = Partial<Record<Section, object>>;

export function Rail({ member, signInHref, menus }: { member: boolean; signInHref?: string; menus?: RailMenus }) {
  const pathname = usePathname();
  const section = sectionOf(pathname);
  const retap = useTabRetap();
  const desktop = useDesktop();
  useSearchShortcut();
  const main = [
    { id: "inicio" as const, label: "Início", icon: House, href: "/inicio" },
    { id: "buscar" as const, label: "Buscar", icon: Search, href: "/jogos" },
    ...(member ? [{ id: "biblioteca" as const, label: "Biblioteca", icon: LibraryBig, href: "/biblioteca" }] : []),
  ];
  return (
    <aside className="shell-sidebar fixed inset-y-0 left-0 z-50 hidden w-[var(--sidebar-w)] flex-col items-center gap-1.5 border-r border-separator bg-[var(--rail-bg)] py-3.5 min-[900px]:flex rail-wide:items-stretch rail-wide:gap-1 rail-wide:px-2.5">
      <NextLink
        href="/inicio"
        prefetch={false}
        scroll={false}
        onClick={(event) => retap(event, "/inicio")}
        aria-label="Clube do Jogo"
        className="mb-2 flex shrink-0 items-center gap-3 rail-wide:pl-2"
      >
        <BrandMark className="size-10 transition-transform duration-200 hover:-rotate-[8deg] hover:scale-[1.06]" />
        <strong className="font-display hidden truncate text-headline text-label rail-wide:block">Clube do Jogo</strong>
      </NextLink>
      <nav aria-label="Navegação principal" className="no-scrollbar flex min-h-0 w-full flex-1 flex-col items-center gap-1.5 overflow-y-auto overflow-x-hidden rail-wide:-mx-2.5 rail-wide:w-auto rail-wide:items-stretch rail-wide:gap-1 rail-wide:px-2.5">
        {main.map((item) => (
          <RailLink
            key={item.id}
            href={item.href}
            icon={item.icon}
            label={item.label}
            active={section === item.id}
            {...menus?.[item.id]}
            aria-keyshortcuts={item.id === "buscar" ? "/" : menus ? "Shift+F10" : undefined}
            onClick={(event) => retap(event, item.href)}
          />
        ))}
        {member && desktop && <RailClubs />}
      </nav>
      <div className="flex w-full shrink-0 flex-col items-center gap-1 pt-1.5 rail-wide:items-stretch">
        {member ? (
          desktop && <RailAccount />
        ) : (
          <>
            <RailLink href="/sobre" prefetch={false} icon={Info} label="Sobre" className="boot-visitor" active={pathname === "/sobre"} />
            <ButtonLink href={signInHref ?? "/entrar"} size="sm" className="boot-visitor mt-1.5 h-[34px] w-[62px] px-0 text-footnote">
              Entrar
            </ButtonLink>
          </>
        )}
      </div>
    </aside>
  );
}
