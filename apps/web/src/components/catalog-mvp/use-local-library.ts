"use client";

import { useEffect, useState } from "react";
import type { LibraryStatus, PersonalLibrary } from "./types";

const PERSONAL_KEY = "clube.catalog-mvp.personal.v1";
const CLUB_KEY = "clube.catalog-mvp.club.v1";
const validId = (value: string) => /^[a-f0-9-]{36}$/i.test(value);

export function useLocalLibrary() {
  const [library, setLibrary] = useState<PersonalLibrary>({});
  const [clubGame, setClubGame] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const read = () => {
      try {
        const raw: unknown = JSON.parse(
          localStorage.getItem(PERSONAL_KEY) || "{}",
        );
        if (!raw || typeof raw !== "object" || Array.isArray(raw))
          throw new Error("invalid library");
        const clean: PersonalLibrary = {};
        for (const [id, status] of Object.entries(raw)) {
          if (
            validId(id) &&
            ["want", "playing", "finished"].includes(String(status))
          )
            clean[id] = status as LibraryStatus;
        }
        const storedClub = localStorage.getItem(CLUB_KEY);
        setLibrary(clean);
        setClubGame(storedClub && validId(storedClub) ? storedClub : null);
        setError("");
      } catch {
        setError(
          "Não foi possível ler os dados deste navegador. As alterações não serão salvas até o armazenamento estar disponível.",
        );
      } finally {
        setHydrated(true);
      }
    };
    read();
    const sync = (event: StorageEvent) => {
      if (!event.key || [PERSONAL_KEY, CLUB_KEY].includes(event.key)) read();
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  function updateLibrary(id: string, status: LibraryStatus | null) {
    if (!hydrated || error) return false;
    const next = { ...library };
    if (status) next[id] = status;
    else delete next[id];
    try {
      localStorage.setItem(PERSONAL_KEY, JSON.stringify(next));
      setLibrary(next);
      return true;
    } catch {
      setError(
        "O navegador não conseguiu salvar sua biblioteca. Verifique o espaço e as permissões de armazenamento e recarregue.",
      );
      return false;
    }
  }

  function updateClub(id: string | null) {
    if (!hydrated || error) return false;
    try {
      if (id) localStorage.setItem(CLUB_KEY, id);
      else localStorage.removeItem(CLUB_KEY);
      setClubGame(id);
      return true;
    } catch {
      setError(
        "Não foi possível salvar a escolha do clube neste navegador. Recarregue após verificar o armazenamento.",
      );
      return false;
    }
  }
  return { library, clubGame, hydrated, error, updateLibrary, updateClub };
}
