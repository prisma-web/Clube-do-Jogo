"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useNav } from "@/hooks/use-nav-target";
import { Check, KeyRound, Plus } from "lucide-react";
import { clubRoleLabels } from "@clube-do-jogo/domain";
import { useClub } from "./club-provider";
import { Sheet } from "./ui/sheet";
import { ListRow, ListSection } from "./ui/list";
import { Badge } from "./ui/badge";
import { clubHref } from "@/lib/sections";
import { ClubMark } from "./club/club-mark";
import { CreateClubSheet, JoinClubSheet } from "./club/club-sheets";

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
  const nav = useNav();
  const pathname = usePathname();
  const [flow, setFlow] = useState<"create" | "join" | null>(null);
  useEffect(() => {
    if (open) for (const item of clubs) nav.prefetch(clubHref(item.slug, pathname));
  }, [clubs, nav, open, pathname]);
  const go = (href: string) => {
    onOpenChange(false);
    nav.push(href);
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
