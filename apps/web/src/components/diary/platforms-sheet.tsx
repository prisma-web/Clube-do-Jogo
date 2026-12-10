"use client";

import { useMemo, useState } from "react";
import { Check } from "lucide-react";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { SearchField } from "@/components/ui/search-field";
import { ConsoleIcon } from "@/components/ui/console-icon";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { platformCatalog } from "@clube-do-jogo/domain/catalog-taxonomy";
import { fetchUserPlatforms } from "@/lib/data";
import { diaryErrorMessage } from "@/lib/diary";
import type { UserPlatform } from "@/lib/types";
import { cn } from "@/lib/utils";
import { personal, useDiary } from "./scope";
import { queryKeys } from "@clube-do-jogo/data";

export function useMyPlatforms() {
  const { supabase, userId, isDemo } = useDiary();
  return useStaleQuery<UserPlatform[]>(queryKeys.diary.platforms, () => fetchUserPlatforms(supabase, userId!, isDemo), Boolean(userId), {
    staleTime: 300_000,
  });
}

export const PlatformsSheet = personal(function PlatformsSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { supabase, userId, isDemo } = useDiary();
  const { show } = useToast();
  const platforms = useMyPlatforms();
  const [filter, setFilter] = useState("");
  const owned = useMemo(() => new Set((platforms.data || []).map((item) => item.igdb_platform_id)), [platforms.data]);
  const visible = useMemo(() => {
    const term = filter.trim().toLocaleLowerCase("pt-BR");
    return platformCatalog.filter(
      (item) => !term || [item.name, item.abbreviation, ...item.aliases].some((name) => name.toLocaleLowerCase("pt-BR").includes(term)),
    );
  }, [filter]);

  async function toggle(item: (typeof platformCatalog)[number]) {
    const has = owned.has(item.id);
    const row: UserPlatform = { igdb_platform_id: item.id, name: item.name, abbreviation: item.abbreviation };
    const apply = (add: boolean) =>
      platforms.setData((current) => {
        const rest = (current || []).filter((entry) => entry.igdb_platform_id !== item.id);
        return add ? [...rest, row].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")) : rest;
      });
    apply(!has);
    if (isDemo) return;
    const { error } = has
      ? await supabase.from("user_platforms").delete().eq("user_id", userId!).eq("igdb_platform_id", item.id)
      : await supabase
          .from("user_platforms")
          .upsert({ user_id: userId!, igdb_platform_id: item.id, name: item.name, abbreviation: item.abbreviation, logo_url: null }, { onConflict: "user_id,igdb_platform_id" });
    if (error) {
      apply(has);
      show({ message: diaryErrorMessage(error, "Não foi possível salvar o console."), tone: "error" });
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Meus consoles">
      <div className="space-y-4">
        <SearchField value={filter} onValueChange={setFilter} label="Filtrar consoles" placeholder="Filtrar" />
        <ul className="card min-h-[22rem] divide-y divide-separator overflow-hidden">
          {visible.map((item) => {
            const has = owned.has(item.id);
            return (
              <li key={item.id}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={has}
                  disabled={!platforms.data}
                  onClick={() => void toggle(item)}
                  className="flex min-h-11 w-full items-center gap-3 px-4 text-left !normal-case !tracking-normal transition-colors duration-100 hover:bg-fill-4 active:bg-fill-3"
                >
                  <ConsoleIcon platform={{ igdb_platform_id: item.id, name: item.name }} className={cn("size-5", has ? "text-label" : "text-label-2")} />
                  <span className={cn("min-w-0 flex-1 truncate text-body", has ? "font-semibold text-label" : "text-label")}>{item.name}</span>
                  <Check aria-hidden className={cn("size-5 shrink-0 text-accent-text", !has && "invisible")} />
                </button>
              </li>
            );
          })}
          {visible.length === 0 && <li className="px-4 py-6 text-center text-subhead text-label-2">Nenhum console com esse nome.</li>}
        </ul>
      </div>
    </Sheet>
  );
});
