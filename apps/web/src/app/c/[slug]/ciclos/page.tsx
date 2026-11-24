"use client";

import { History } from "lucide-react";
import { useApp } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { EmptyState } from "@/components/ui/empty-state";
import { ListRow, ListSection } from "@/components/ui/list";
import { Page, PageHeader } from "@/components/ui/page";
import { Poster } from "@/components/ui/poster";
import { formatCycle, formatMonth } from "@/lib/utils";

/** The club's closed cycles, newest first; each opens its own page. */
export default function PastCyclesPage() {
  const { club } = useClub();
  const { cycles } = useApp();
  const base = `/c/${club!.slug}`;
  const past = cycles.filter((cycle) => cycle.status === "closed").sort((a, b) => b.month.localeCompare(a.month));
  return (
    <Page>
      <PageHeader
        title="Ciclos anteriores"
        subtitle={past.length ? `${past.length} ${past.length === 1 ? "ciclo encerrado" : "ciclos encerrados"}` : club!.name}
        back={base}
        backLabel={club!.name}
      />
      {past.length ? (
        <ListSection>
          {past.map((cycle) => (
            <ListRow
              key={cycle.month}
              leading={<Poster thumb src={cycle.game?.image_url} title={cycle.game?.title || "Jogo"} className="w-11" />}
              title={cycle.game?.title || "Jogo não definido"}
              subtitle={`${formatCycle(cycles, cycle.month).split(" · ")[0]} · ${formatMonth(cycle.month)}`}
              href={`${base}/ciclos/${cycle.month}`}
              className="min-h-[4.5rem]"
            />
          ))}
        </ListSection>
      ) : (
        <EmptyState
          icon={<History />}
          title="Nenhum ciclo encerrado"
          message="Quando o ciclo atual terminar, ele fica guardado aqui: o jogo, o progresso final da turma, a conversa e as suas anotações."
        />
      )}
    </Page>
  );
}
