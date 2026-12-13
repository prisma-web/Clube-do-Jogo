"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Ban, Check, CircleCheck, CircleSlash, Lock, TriangleAlert } from "lucide-react";
import { addGameToClubVote, readAddToVoteTarget, removeGameFromClubVote, voteEffectsGeneration } from "@clube-do-jogo/data";
import {
  addToVoteConfirmLabel,
  addToVoteLabels,
  addToVoteState,
  addToVoteStep,
  addToVoteStateLabel,
  addToVoteToast,
  canAddToVote,
  initialAddToVoteSelection,
  knownAddToVoteOutcome,
  trackVote,
  voteBallot,
  type AddToVoteOutcome,
  type AddToVoteTarget,
} from "@clube-do-jogo/domain";
import { useAppPick } from "@/components/app-provider";
import { ClubMark } from "@/components/club/club-mark";
import { useClub, type Club } from "@/components/club-context";
import { clubSlugFromPath } from "@/components/club-provider";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { sendVoteSideEffects } from "@/lib/vote-effects";
import { voteLedger } from "@clube-do-jogo/client";

export type VoteGame = { id: string; title: string };

type Request = { game: VoteGame; open: boolean; clubId: string | null };
let request: Request | null = null;
let generation = 0;
const listeners = new Set<() => void>();
const setRequest = (next: Request | null) => {
  request = next;
  listeners.forEach((listener) => listener());
};
const subscribe = (callback: () => void) => {
  listeners.add(callback);
  return () => void listeners.delete(callback);
};
const getRequest = () => request;
const openAddToVote = (game: VoteGame, clubId: string | null) => {
  generation += 1;
  setRequest({ game, open: true, clubId });
};

function readTarget(club: Club, game: VoteGame, userId: string) {
  return readAddToVoteTarget(createClient(club.id), { clubId: club.id, userId, gameId: game.id });
}

async function addToClub(club: Club, game: VoteGame, userId: string, voteMonth: string) {
  const ballot = voteBallot(club.id, userId, voteMonth);
  const supabase = createClient(club.id);
  const generation = voteEffectsGeneration();
  try {
    const result = await trackVote(voteLedger, ballot, game.id, "would_play", () => addGameToClubVote(supabase, { clubId: club.id, userId, gameId: game.id, voteMonth }));
    sendVoteSideEffects(userId, result.effects, generation);
    return result.outcome;
  } catch {
    return "failed";
  }
}

function removeFromClub(club: Club, game: VoteGame, userId: string, voteMonth: string) {
  return trackVote(voteLedger, voteBallot(club.id, userId, voteMonth), game.id, null, () =>
    removeGameFromClubVote(createClient(club.id), { clubId: club.id, userId, gameId: game.id, voteMonth }),
  );
}

export function useAddToVote() {
  const { user, isDemo, showError } = useAppPick("user", "isDemo", "showError");
  const { clubs } = useClub();
  const slug = clubSlugFromPath(usePathname());
  const clubId = clubs.find((club) => club.slug === slug)?.id ?? null;
  const { show } = useToast();
  const latest = useRef({ user, isDemo, showError, clubs, clubId, show });
  useEffect(() => {
    latest.current = { user, isDemo, showError, clubs, clubId, show };
  });
  return useCallback(async (game: VoteGame) => {
    const { user, isDemo, showError, clubs, clubId, show } = latest.current;
    const step = addToVoteStep({ isDemo, signedIn: Boolean(user), clubCount: clubs.length });
    if (step === "demo") return void show({ message: addToVoteLabels.demo });
    if (step === "no-clubs" || !user) return void show({ message: addToVoteLabels.noClubs });
    if (step === "pick") return openAddToVote(game, clubId);
    const [club] = clubs;
    let target: AddToVoteTarget;
    try {
      target = await readTarget(club, game, user.id);
    } catch (error) {
      return showError(error);
    }
    const known = knownAddToVoteOutcome(addToVoteState(target));
    const outcome = known ?? (await addToClub(club, game, user.id, target.voteMonth!));
    if (outcome !== "added") return void show({ message: addToVoteToast(outcome, game.title, club.name), tone: outcome === "failed" ? "error" : "default" });
    show({
      message: addToVoteToast(outcome, game.title, club.name),
      undo: () => void removeFromClub(club, game, user.id, target.voteMonth!).then(({ error }) => error && showError(error)),
    });
  }, []);
}

type Row = { status: "loading" } | { status: "error" } | { status: "ready"; target: AddToVoteTarget };

const OUTCOME_ICONS: Record<AddToVoteOutcome, typeof Check> = {
  added: Check,
  already: CircleCheck,
  limit: CircleSlash,
  blocked: Ban,
  failed: TriangleAlert,
};

function OutcomeBadge({ outcome }: { outcome: AddToVoteOutcome }) {
  const Icon = OUTCOME_ICONS[outcome];
  const tone = outcome === "added" ? "tone-positive" : outcome === "already" ? "" : outcome === "failed" ? "tone-negative" : "tone-warning";
  return (
    <span data-outcome={outcome} className={cn("flex items-center gap-1.5 text-subhead font-semibold", tone ? `${tone} tone-text` : "text-label-2")}>
      <Icon aria-hidden className="size-4 shrink-0" strokeWidth={2.4} />
      {addToVoteLabels.outcomes[outcome]}
    </span>
  );
}

export function AddToVoteLayer() {
  const current = useSyncExternalStore(subscribe, getRequest, getRequest);
  if (!current) return null;
  return <AddToVoteSheet key={`${current.game.id}:${generation}`} request={current} />;
}

function AddToVoteSheet({ request: { game, open, clubId } }: { request: Request }) {
  const { user } = useAppPick("user");
  const { clubs } = useClub();
  const [rows, setRows] = useState<Record<string, Row>>(() => Object.fromEntries(clubs.map((club) => [club.id, { status: "loading" }])));
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(null);
  const [results, setResults] = useState<Record<string, AddToVoteOutcome> | null>(null);
  const [saving, setSaving] = useState(false);
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    void Promise.all(
      clubs.map((club) =>
        readTarget(club, game, userId).then(
          (target): [string, Row] => [club.id, { status: "ready", target }],
          (): [string, Row] => [club.id, { status: "error" }],
        ),
      ),
    ).then((entries) => {
      if (!alive) return;
      const next = Object.fromEntries(entries);
      setRows(next);
      const targets = entries.flatMap(([, row]) => (row.status === "ready" ? [row.target] : []));
      setSelected((chosen) => chosen ?? new Set(initialAddToVoteSelection(targets, clubId)));
    });
    return () => {
      alive = false;
    };
  }, [clubId, clubs, game, userId]);

  const loading = Object.values(rows).some((row) => row.status === "loading");
  const chosen = selected ?? new Set<string>();

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current ?? []);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function confirm() {
    if (!userId || !chosen.size) return;
    setSaving(true);
    const entries = await Promise.all(
      clubs
        .filter((club) => chosen.has(club.id))
        .map(async (club): Promise<[string, AddToVoteOutcome]> => {
          const row = rows[club.id];
          if (row?.status !== "ready") return [club.id, "failed"];
          if (!canAddToVote(row.target)) return [club.id, knownAddToVoteOutcome(addToVoteState(row.target)) ?? "blocked"];
          return [club.id, await addToClub(club, game, userId, row.target.voteMonth!)];
        }),
    );
    setResults(Object.fromEntries(entries));
    setSaving(false);
  }

  const close = (next: boolean) => {
    if (!next) setRequest({ game, open: false, clubId });
  };

  const footer = results ? (
    <Button block onClick={() => close(false)}>
      {addToVoteLabels.done}
    </Button>
  ) : (
    <Button block loading={saving} disabled={loading || chosen.size === 0} onClick={() => void confirm()}>
      {addToVoteConfirmLabel(chosen.size)}
    </Button>
  );

  return (
    <Sheet open={open} onOpenChange={close} title={addToVoteLabels.title} description={game.title} footer={footer}>
      <div className="space-y-3">
        <p className="px-1 text-subhead text-label-2">{addToVoteLabels.description}</p>
        <ul className="card divide-y divide-separator overflow-hidden" data-add-to-vote-clubs>
          {clubs.map((club) => {
            const row = rows[club.id] ?? { status: "loading" };
            const outcome = results?.[club.id];
            const target = row.status === "ready" ? row.target : null;
            const state = target ? addToVoteState(target) : null;
            const selectable = !results && state === "open";
            const checked = selectable && chosen.has(club.id);
            const status =
              row.status === "loading" ? (
                <Skeleton className="mt-1 h-3.5 w-28" />
              ) : row.status === "error" ? (
                <span className="tone-negative tone-text">{addToVoteLabels.loadFailed}</span>
              ) : (
                <span className="flex items-center gap-1">
                  {state === "locked" && <Lock aria-hidden className="size-3.5 shrink-0" />}
                  {addToVoteStateLabel(state!, target!.myChoice)}
                </span>
              );
            const body = (
              <>
                <ClubMark club={club} className="size-9 shrink-0 text-footnote" />
                <span className="min-w-0 flex-1 py-2.5">
                  <span className="block truncate text-body text-label">{club.name}</span>
                  {!(results && outcome) && <span className="mt-0.5 block text-subhead text-label-2">{status}</span>}
                </span>
              </>
            );
            if (results)
              return (
                <li key={club.id} data-club={club.id} className="flex min-h-[3.75rem] items-center gap-3 px-4">
                  {body}
                  {outcome && <OutcomeBadge outcome={outcome} />}
                </li>
              );
            return (
              <li key={club.id} data-club={club.id}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  disabled={!selectable}
                  onClick={() => toggle(club.id)}
                  className="flex min-h-[3.75rem] w-full items-center gap-3 px-4 text-left !normal-case !tracking-normal transition-colors duration-100 enabled:hover:bg-fill-4 enabled:active:bg-fill-3 disabled:cursor-default"
                >
                  {body}
                  <span
                    aria-hidden
                    className={cn(
                      "grid size-6 shrink-0 place-items-center rounded-full border-2 transition-colors",
                      checked ? "border-transparent bg-accent-solid text-accent-fg" : "border-separator",
                      !selectable && "opacity-0",
                    )}
                  >
                    {checked && <Check className="size-4" strokeWidth={3} />}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </Sheet>
  );
}
