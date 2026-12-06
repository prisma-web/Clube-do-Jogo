"use client";

import { saveRatingScale } from "@clube-do-jogo/data";
import { ratingScaleLabels, type RatingScale } from "@clube-do-jogo/domain";
import { useDiary } from "@/components/diary/scope";
import { ListRow, ListSection } from "@/components/ui/list";
import { Page, PageHeader } from "@/components/ui/page";
import { Segmented } from "@/components/ui/segmented";
import { useToast } from "@/components/ui/toast";
import { useRatingScale } from "@/hooks/use-rating-scale";
import { diaryErrorMessage } from "@/lib/diary";

export default function Preferences() {
  const { supabase, userId, isDemo } = useDiary();
  const { show } = useToast();
  const [scale, setScale] = useRatingScale();
  const choose = (next: RatingScale) => {
    setScale(next);
    if (!isDemo && userId)
      saveRatingScale(supabase, userId, next).catch((error: unknown) => {
        setScale(scale);
        show({ message: diaryErrorMessage(error), tone: "error" });
      });
  };
  return (
    <Page width="sm">
      <PageHeader back="/conta" backLabel="Ajustes" title="Preferências" />
      <ListSection>
        <ListRow
          title="Notas"
          trailing={
            <Segmented
              label="Notas"
              size="sm"
              value={String(scale) as "5" | "10"}
              onChange={(value) => choose(value === "10" ? 10 : 5)}
              options={[
                { value: "5", label: ratingScaleLabels[5] },
                { value: "10", label: ratingScaleLabels[10] },
              ]}
            />
          }
        />
      </ListSection>
    </Page>
  );
}
