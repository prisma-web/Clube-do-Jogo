"use client";

import { useState } from "react";
import { saveFavoriteGenres } from "@clube-do-jogo/data";
import { FAVORITE_GENRES_MAX, PROFILE_GENRES, toggleGenre, type ProfileGenre } from "@clube-do-jogo/domain";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { diaryErrorMessage } from "@/lib/diary";
import { useDiary } from "./scope";

function Picker({ initial, onSaved }: { initial: readonly ProfileGenre[]; onSaved: (genres: ProfileGenre[]) => void }) {
  const { supabase, userId } = useDiary();
  const { show } = useToast();
  const [genres, setGenres] = useState<ProfileGenre[]>([...initial]);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      await saveFavoriteGenres(supabase, userId!, genres);
      onSaved(genres);
    } catch (error) {
      show({ message: diaryErrorMessage(error, "Não foi possível salvar os gêneros."), tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5 pt-1">
      <p className="text-subhead text-label-2">
        Escolha até {FAVORITE_GENRES_MAX}. Eles aparecem no seu perfil.
      </p>
      <div role="group" aria-label="Gêneros" className="flex flex-wrap gap-2">
        {PROFILE_GENRES.map(({ key, label }) => {
          const selected = genres.includes(key);
          return (
            <Chip
              key={key}
              selected={selected}
              disabled={!selected && genres.length >= FAVORITE_GENRES_MAX}
              onClick={() => setGenres((current) => toggleGenre(current, key))}
            >
              {label}
            </Chip>
          );
        })}
      </div>
      <Button block size="lg" loading={saving} onClick={() => void save()}>
        Salvar gêneros
      </Button>
    </div>
  );
}

export function GenresSheet({
  open,
  onOpenChange,
  genres,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  genres: readonly ProfileGenre[];
  onSaved: (genres: ProfileGenre[]) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Gêneros preferidos">
      {open && <Picker initial={genres} onSaved={onSaved} />}
    </Sheet>
  );
}
