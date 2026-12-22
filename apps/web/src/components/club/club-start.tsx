"use client";

import { clubStartCopy } from "@clube-do-jogo/domain";
import { useAppPick } from "@/components/app-provider";
import { ClubCover } from "@/components/club/club-art";
import { useClub } from "@/components/club-provider";
import { ButtonLink } from "@/components/ui/button";

export function ClubStart() {
  const { club } = useClub();
  const { isAdmin, cycles } = useAppPick("isAdmin", "cycles");
  const copy = clubStartCopy({ admin: isAdmin, started: cycles.length > 0 });
  return (
    <section aria-label="Jogo do ciclo" className="month-card month-card-start card">
      <ClubCover club={club!} className="month-card-cover" />
      <div className="month-card-text justify-center">
        <h2 className="month-card-title font-display !mt-0 text-label">{copy.title}</h2>
        <p className="max-w-[54ch] text-callout text-label-2">{copy.message}</p>
        {isAdmin && (
          <ButtonLink href={`/c/${club!.slug}/jogos`} className="mt-6 self-start">
            Abrir catálogo
          </ButtonLink>
        )}
      </div>
    </section>
  );
}
