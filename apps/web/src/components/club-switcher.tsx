"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useAppRouter } from "@/hooks/use-app-router";
import { Check, KeyRound, Plus } from "lucide-react";
import { clubRoleLabels } from "@clube-do-jogo/domain";
import { useClub } from "./club-provider";
import { Sheet } from "./ui/sheet";
import { ListRow, ListSection } from "./ui/list";
import { Badge } from "./ui/badge";
import { clubHomeHref, clubTabHref, isClubHome, isClubTab } from "@/lib/sections";
import { ClubMark } from "./club/club-mark";
import { CreateClubSheet, JoinClubSheet } from "./club/club-sheets";

export { ClubMark };

export function clubHref(slug: string, pathname: string) {
  const sub = pathname.match(/^\/c\/[^/]+\/([^/]+)/)?.[1];
  if (sub && ["jogos", "encontros", "conversa"].includes(sub)) return `/c/${slug}/${sub}`;
  const tab = isClubHome(pathname) ? new URLSearchParams(window.location.search).get("aba") : null;
  return isClubTab(tab) ? clubTabHref(slug, tab) : clubHomeHref(slug);
}

export function ClubSwitcherSheet({
  open,
  onOpenChange,
  badges,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  badges: Record<string, number>;
}) {
  const { clubs, club } = useClub();
  const router = useAppRouter();
  const pathname = usePathname();
  const [flow, setFlow] = useState<"create" | "join" | null>(null);
  useEffect(() => {
    if (open) for (const item of clubs) router.prefetch(clubHref(item.slug, pathname));
  }, [clubs, open, pathname, router]);
  const go = (href: string) => {
    onOpenChange(false);
    router.push(href, { scroll: false });
  };
  const start = (next: "create" | "join") => {
    onOpenChange(false);
    setFlow(next);
  };
  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange} title="Seus clubes">
        <div className="space-y-6 pt-1">
          {clubs.length > 0 && (
            <ListSection>
              {clubs.map((item) => (
                <ListRow
                  key={item.id}
                  leading={<ClubMark club={item} />}
                  title={item.name}
                  subtitle={clubRoleLabels[item.role]}
                  selected={item.id === club?.id}
                  trailing={
                    <>
                      <Badge count={badges[item.id]} label={`${badges[item.id] || 0} não lidas`} />
                      {item.id === club?.id && <Check aria-label="Clube atual" className="size-5 text-accent-text" />}
                    </>
                  }
                  onClick={() => go(clubHref(item.slug, pathname))}
                />
              ))}
            </ListSection>
          )}
          <ListSection>
            <ListRow
              leading={<Plus className="size-5 text-accent-text" />}
              title={<span className="text-accent-text">Criar clube</span>}
              onClick={() => start("create")}
            />
            <ListRow
              leading={<KeyRound className="size-5 text-accent-text" />}
              title={<span className="text-accent-text">Entrar com código</span>}
              onClick={() => start("join")}
            />
          </ListSection>
        </div>
      </Sheet>
      <CreateClubSheet open={flow === "create"} onOpenChange={(next) => !next && setFlow(null)} />
      <JoinClubSheet open={flow === "join"} onOpenChange={(next) => !next && setFlow(null)} />
    </>
  );
}
