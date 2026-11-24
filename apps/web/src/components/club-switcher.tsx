"use client";

import { useRouter, usePathname } from "next/navigation";
import { Check, KeyRound, Plus } from "lucide-react";
import { useClub, type Club } from "./club-provider";
import { Sheet } from "./ui/sheet";
import { ListRow, ListSection } from "./ui/list";
import { Badge } from "./ui/badge";
import { initials } from "@/lib/utils";

const roleLabel: Record<Club["role"], string> = {
  owner: "Dono",
  admin: "Administrador",
  member: "Membro",
};

/** Monograma do clube: as iniciais sobre o acento do tema (até haver avatar próprio de clube). */
export function ClubMark({ club, className = "size-9 text-footnote" }: { club: Pick<Club, "name">; className?: string }) {
  return (
    <span
      aria-hidden
      className={`theme-logo inline-grid shrink-0 place-items-center rounded-[30%] bg-[linear-gradient(135deg,var(--accent),var(--accent-2))] font-bold text-accent-fg ${className}`}
    >
      {initials(club.name)}
    </span>
  );
}

/** Para onde ir ao trocar de clube: a mesma sub-rota no outro clube (ou o jogo do ciclo). */
export function clubHref(slug: string, pathname: string) {
  const sub = pathname.match(/^\/c\/[^/]+\/([^/]+)/)?.[1];
  const keep = sub && ["jogo-do-mes", "ranking", "jogos", "membros"].includes(sub) ? sub : "jogo-do-mes";
  return `/c/${slug}/${keep}`;
}

/**
 * Sheet de clubes: cada clube com monograma, nome, papel e badge de não lidas; depois "Criar clube" e
 * "Entrar com código". Trocar de clube é navegação no cliente: o ClubProvider continua montado, nada recarrega.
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
  const go = (href: string) => {
    onOpenChange(false);
    router.push(href, { scroll: false });
  };
  return (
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
            onClick={() => go("/clubes")}
          />
          <ListRow
            leading={<KeyRound className="size-5 text-accent-text" />}
            title={<span className="text-accent-text">Entrar com código</span>}
            onClick={() => go("/clubes?entrar=codigo")}
          />
        </ListSection>
      </div>
    </Sheet>
  );
}
