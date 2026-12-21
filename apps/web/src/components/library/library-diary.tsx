"use client";

import { NotebookPen, Plus, Sparkles } from "lucide-react";
import { getRetrospectiveAvailability, profileDiaryNumbers, retrospectiveHref } from "@clube-do-jogo/domain";
import { useClub } from "@/components/club-provider";
import { DiaryMonths } from "@/components/diary/parts";
import { useDiaryLogs, useProfileStats } from "@/components/diary/profile-diary-sections";
import { useDiary } from "@/components/diary/scope";
import { openRegistroSheet } from "@/components/registros/registro-store";
import { useGameActions } from "@/components/registros/use-game-actions";
import { Button } from "@/components/ui/button";
import { Counts } from "@/components/ui/counts";
import { EmptyState } from "@/components/ui/empty-state";
import { ListRow, ListSection } from "@/components/ui/list";
import { QueryState } from "@/components/ui/query-state";
import { Skeleton } from "@/components/ui/skeleton";

function DiarySkeleton() {
  return (
    <div className="space-y-6" aria-label="Carregando o diário">
      {[4, 3].map((rows, group) => (
        <div key={group}>
          <Skeleton className="mb-2 ml-4 h-4 w-32" />
          <div className="card divide-y divide-separator overflow-hidden">
            {Array.from({ length: rows }).map((_, index) => (
              <div key={index} className="flex min-h-[4.25rem] items-center gap-3 px-4 py-2">
                <Skeleton className="h-9 w-9" />
                <Skeleton className="aspect-[3/4] w-11 rounded-[8px]" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-3/5" />
                  <Skeleton className="h-3 w-1/3" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function YearSummary() {
  const { userId } = useDiary();
  const { clubs } = useClub();
  const stats = useProfileStats(userId);
  const retrospective = getRetrospectiveAvailability();
  return (
    <div className="space-y-4">
      <div className="min-h-10">
        {stats.data?.visible && <Counts items={profileDiaryNumbers(stats.data, new Date().getFullYear())} />}
      </div>
      {retrospective.active && clubs.length > 0 && (
        <ListSection className="min-[900px]:max-w-xl">
          <ListRow
            leading={<Sparkles aria-hidden className="size-5 text-accent-text" />}
            title={`Retrospectiva ${retrospective.year}`}
            subtitle={`Disponível até ${retrospective.endsLabel}`}
            href={retrospectiveHref(null, retrospective.year)}
          />
        </ListSection>
      )}
    </div>
  );
}

export function LibraryDiary() {
  const { userId } = useDiary();
  const diary = useDiaryLogs(userId);
  const { edit } = useGameActions();

  return (
    <div className="max-w-2xl space-y-6 min-[900px]:max-w-none min-[900px]:space-y-8">
      <YearSummary />
      <QueryState
        query={diary}
        skeleton={<DiarySkeleton />}
        isEmpty={(page) => page.entries.length === 0}
        empty={
          <EmptyState
            icon={<NotebookPen />}
            title="Seu diário está vazio"
            action={
              <Button onClick={() => openRegistroSheet({ kind: "pick" })}>
                <Plus aria-hidden />
                Registrar um jogo
              </Button>
            }
          />
        }
      >
        {(page) => (
          <div className="space-y-6">
            <DiaryMonths entries={page.entries} onOpen={(entry) => void edit(entry.game, entry)} />
            {page.hasMore && (
              <div className="flex justify-center">
                <Button variant="gray" loading={diary.loadingMore} onClick={() => void diary.loadMore()}>
                  Mostrar mais antigos
                </Button>
              </div>
            )}
          </div>
        )}
      </QueryState>
    </div>
  );
}
