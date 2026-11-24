"use client";

import { useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { Check, KeyRound, Plus } from "lucide-react";
import { useClub, type Club } from "./club-provider";
import { Sheet } from "./ui/sheet";
import { ListRow, ListSection } from "./ui/list";
import { Badge } from "./ui/badge";
import { clubHomeHref } from "@/lib/sections";
import { ClubMark } from "./club/club-mark";
import { CreateClubSheet, JoinClubSheet } from "./club/club-sheets";

export { ClubMark };

const roleLabel: Record<Club["role"], string> = {
  owner: "Dono",
  admin: "Administrador",
  member: "Membro",
};

/** Para onde ir ao trocar de clube: a mesma seção no outro clube, ou o hub dele. */
export function clubHref(slug: string, pathname: string) {
  const sub = pathname.match(/^\/c\/[^/]+\/([^/]+)/)?.[1];
  const keep = sub && ["jogo-do-mes", "ranking", "jogos", "membros", "encontros", "conversa"].includes(sub);
  return keep ? `/c/${slug}/${sub}` : clubHomeHref(slug);
}

/**
 * Sheet de clubes: cada clube com monograma, nome, papel e badge de não lidas; depois "Criar clube" e
 * "Entrar com código", cada um na sua sheet. Trocar de clube é navegação no cliente: o ClubProvider continua
 * montado, nada recarrega.
 */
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
  const router = useRouter();
  const pathname = usePathname();
  // "Criar clube" e "Entrar com código" abrem a própria sheet no lugar desta (uma camada por vez).
  const [flow, setFlow] = useState<"create" | "join" | null>(null);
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
                  subtitle={roleLabel[item.role]}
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
