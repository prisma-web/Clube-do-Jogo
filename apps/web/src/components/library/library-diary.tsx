"use client";

import { useState } from "react";
import { NotebookPen, Plus, Sparkles } from "lucide-react";
import { getRetrospectiveAvailability, profileDiaryNumbers } from "@clube-do-jogo/domain";
import { useClub } from "@/components/club-provider";
import { LogDetailSheet, useLogDetailUrl } from "@/components/diary/log-detail-sheet";
import { LogGameSheet } from "@/components/diary/log-game-sheet";
import { DiaryMonths } from "@/components/diary/parts";
import { useDiaryLogs, useProfileStats } from "@/components/diary/profile-diary-sections";
import { personal, useDiary } from "@/components/diary/scope";
import { retrospectiveHref } from "@/components/retrospective/retrospective-banner";
import { Button, IconButton } from "@/components/ui/button";
import { Counts } from "@/components/ui/counts";
import { EmptyState } from "@/components/ui/empty-state";
import { ListRow, ListSection } from "@/components/ui/list";
import { Page, PageHeader } from "@/components/ui/page";
import { QueryState } from "@/components/ui/query-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { diaryErrorMessage, fetchDiaryPage } from "@/lib/diary";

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
        <ListSection>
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

export const LibraryDiary = personal(function LibraryDiary() {
  const { supabase, userId } = useDiary();
  const { show } = useToast();
  const diary = useDiaryLogs(userId);
  const detail = useLogDetailUrl(diary.data?.entries);
  const [loadingMore, setLoadingMore] = useState(false);
  const [logging, setLogging] = useState(false);

  async function loadMore() {
    if (!diary.data || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await fetchDiaryPage(supabase, userId!, { offset: diary.data.entries.length });
      diary.setData((current) => {
        const known = new Set((current?.entries || []).map((entry) => entry.id));
        return { entries: [...(current?.entries || []), ...page.entries.filter((entry) => !known.has(entry.id))], hasMore: page.hasMore };
      });
    } catch (error) {
      show({ message: diaryErrorMessage(error, "Não foi possível carregar mais registros."), tone: "error" });
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <Page width="md">
      <PageHeader
        title="Diário"
        back="/biblioteca"
        trailing={
          <IconButton label="Registrar um jogo" variant="tinted" onClick={() => setLogging(true)}>
            <Plus />
          </IconButton>
        }
      />
      <YearSummary />
      <QueryState
        query={diary}
        skeleton={<DiarySkeleton />}
        empty={
          <EmptyState
            icon={<NotebookPen />}
            title="Seu diário está vazio"
            action={
              <Button onClick={() => setLogging(true)}>
                <Plus aria-hidden />
                Registrar um jogo
              </Button>
            }
          />
        }
      >
        {(page) => (
          <div className="space-y-6">
            <DiaryMonths entries={page.entries} onOpen={detail.show} />
            {page.hasMore && (
              <div className="flex justify-center">
                <Button variant="gray" loading={loadingMore} onClick={() => void loadMore()}>
                  Mostrar mais antigos
                </Button>
              </div>
            )}
          </div>
        )}
      </QueryState>
      <LogDetailSheet entry={detail.entry} onClose={detail.close} />
      <LogGameSheet open={logging} onOpenChange={setLogging} game={null} />
    </Page>
  );
});
