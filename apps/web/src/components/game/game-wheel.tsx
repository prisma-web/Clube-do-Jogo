"use client";

/**
 * The game's quick menu: what can be done to a game without opening its page.
 *
 *   Registrar · Status (→ the six statuses) · Favorito · Lista · Votação (→ which club, when more than one is open)
 *
 * Holding a cover on touch opens it as the Roda (a full wheel around the finger: a grid cover is rarely at the very
 * edge, and the wheel's centre moves inward when it is); a right-click, the menu key or the card's "…" open it as a
 * list (`HoldList`). Everything here also exists on the game page; the menu is the shortcut. `GameMarksProvider` gives the cards the
 * person's status and favorites (from the diary caches, so a change made here or anywhere else shows at once);
 * `GameSheetsLayer` (mounted once by the shell) hosts the Registrar and Lista sheets a wheel opens.
 */
import { createContext, useContext, useMemo, useSyncExternalStore } from "react";
import { Bookmark, Gamepad2, Heart, ListPlus, NotebookPen, ThumbsUp, Trash2 } from "lucide-react";
import { GAME_STATUSES, GAME_STATUS_LABELS, type GameStatus } from "@clube-do-jogo/domain";
import { useApp } from "@/components/app-provider";
import { ClubMark } from "@/components/club/club-mark";
import { useClub, type Club } from "@/components/club-context";
import { statusIcons } from "@/components/diary/game-status-menu";
import { LogGameSheet } from "@/components/diary/log-game-sheet";
import { patchQuery, personal, useDiary } from "@/components/diary/scope";
import { useDiaryActions } from "@/components/diary/use-diary-actions";
import { AddToListSheet } from "@/components/game/add-to-list-sheet";
import { holdList } from "@/components/ui/hold-list";
import type { QuickItem, QuickMenu } from "@/components/ui/hold-press";
import { useQuickMenu } from "@/components/ui/quick-menu";
import { useToast } from "@/components/ui/toast";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { apiFetch } from "@/lib/api-client";
import { diaryKeys, fetchFavorites, fetchShelves, type DiaryGame, type FavoriteEntry, type ShelfEntry } from "@/lib/diary";
import { createClient } from "@/lib/supabase/client";
import { shiftMonth } from "@/lib/utils";

// ───────────────────────── sheets ─────────────────────────

type SheetRequest = { kind: "log" | "list"; game: DiaryGame | null; seq: number };
let sheet: SheetRequest | null = null;
/** The last game shown, kept while a sheet animates out. */
let shownGame: DiaryGame | null = null;
let sheetSeq = 0;
const sheetListeners = new Set<() => void>();
const emitSheet = () => sheetListeners.forEach((listener) => listener());
const subscribeSheet = (callback: () => void) => {
  sheetListeners.add(callback);
  return () => void sheetListeners.delete(callback);
};
const getSheet = () => sheet;

/** Opens "Registrar" (without a game: the sheet asks which) or "Adicionar a uma lista" from anywhere. */
export function openGameSheet(kind: "log" | "list", game: DiaryGame | null) {
  if (kind === "list" && !game) return;
  shownGame = game;
  sheet = { kind, game, seq: ++sheetSeq };
  emitSheet();
}

function closeGameSheet() {
  if (!sheet) return;
  sheet = null;
  emitSheet();
}

/** Mounted once by the shell: the sheets a wheel opens. */
export const GameSheetsLayer = personal(function GameSheetsLayer() {
  const request = useSyncExternalStore(subscribeSheet, getSheet, () => null);
  const game = request?.game ?? (request ? null : shownGame);
  const onOpenChange = (open: boolean) => {
    if (!open) closeGameSheet();
  };
  return (
    <>
      <LogGameSheet open={request?.kind === "log"} onOpenChange={onOpenChange} game={request?.kind === "log" ? request.game : game} />
      {game && <AddToListSheet key={game.id} open={request?.kind === "list"} onOpenChange={onOpenChange} game={game} />}
    </>
  );
});

// ───────────────────────── marks ─────────────────────────

interface GameMarks {
  status: ReadonlyMap<string, GameStatus>;
  favorites: ReadonlySet<string>;
}

const MarksContext = createContext<GameMarks | null>(null);

/** The person's statuses and favorites for the cards inside (a status badge, the wheel's current state). */
export const GameMarksProvider = personal(function GameMarksProvider({ children }: { children: React.ReactNode }) {
  const { supabase, userId, isDemo } = useDiary();
  const shelves = useStaleQuery<ShelfEntry[]>(
    diaryKeys.shelves(userId || ""),
    () => (isDemo ? Promise.resolve([]) : fetchShelves(supabase, userId!)),
    Boolean(userId),
  );
  const favorites = useStaleQuery<FavoriteEntry[]>(
    diaryKeys.favorites(userId || ""),
    () => (isDemo ? Promise.resolve([]) : fetchFavorites(supabase, userId!)),
    Boolean(userId),
    { isEmpty: (entries) => entries.length === 0 },
  );
  const value = useMemo<GameMarks>(
    () => ({
      status: new Map((shelves.data || []).map((entry) => [entry.game.id, entry.status])),
      favorites: new Set((favorites.data || []).map((entry) => entry.game.id)),
    }),
    [favorites.data, shelves.data],
  );
  return <MarksContext.Provider value={value}>{children}</MarksContext.Provider>;
});

// ───────────────────────── votação ─────────────────────────

/** Each club's open cycle month (null = no open cycle), for a minute: the vote month is the month after it. */
const openCycles = new Map<string, { month: string | null; at: number }>();

/** The clubs with an open vote, once loaded (read synchronously at the pick when it is already known). */
let openVotes: { at: number; clubs: string; value: Array<{ club: Club; month: string }> } | null = null;

function knownOpenVotes(clubs: Club[]) {
  const ids = clubs.map((club) => club.id).join();
  return openVotes && openVotes.clubs === ids && Date.now() - openVotes.at < 60_000 ? openVotes.value : null;
}

async function loadOpenVotes(clubs: Club[]) {
  const known = knownOpenVotes(clubs);
  if (known) return known;
  const ids = clubs.map((club) => club.id).join();
  const months = await Promise.all(clubs.map((club) => openCycleMonth(club)));
  const value = clubs.flatMap((club, index) => (months[index] ? [{ club, month: months[index]! }] : []));
  openVotes = { at: Date.now(), clubs: ids, value };
  return value;
}

async function openCycleMonth(club: Club): Promise<string | null> {
  const cached = openCycles.get(club.id);
  if (cached && Date.now() - cached.at < 60_000) return cached.month;
  const { data, error } = await createClient(club.id)
    .from("club_cycles")
    .select("month")
    .eq("status", "active")
    .order("month", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  const month = (data?.month as string | undefined) ?? null;
  openCycles.set(club.id, { month, at: Date.now() });
  return month;
}

// ───────────────────────── the wheel ─────────────────────────

const icon = (Icon: typeof Bookmark, props?: { fill?: boolean }) => (
  <Icon aria-hidden strokeWidth={2.1} className={props?.fill ? "fill-current" : undefined} />
);

function Hub({ game }: { game: DiaryGame }) {
  // The cover in the hub says which game the wheel is about.
  return game.image_url ? (
    <img src={game.image_url} alt="" draggable={false} className="size-full object-cover" />
  ) : (
    <Gamepad2 aria-hidden />
  );
}

/**
 * The wheel for one game: `trigger` goes on the card's link (hold, right-click, menu key), `openFrom(button)` opens
 * it from a "…" button. `status`: pass it when the caller knows it (a shelf); otherwise the marks provider's.
 */
export function useGameWheel(game: DiaryGame, { status: known }: { status?: GameStatus | null } = {}) {
  const marks = useContext(MarksContext);
  const actions = useDiaryActions();
  const { cacheKey, userId, isDemo } = useDiary();
  const { clubs } = useClub();
  const { showError } = useApp();
  const toast = useToast();
  const status = known !== undefined ? known : (marks?.status.get(game.id) ?? null);
  const favorite = marks?.favorites.has(game.id) ?? false;

  const statusMenu = (current: GameStatus | null): QuickMenu => ({
    shape: "full",
    title: current ? `Status: ${GAME_STATUS_LABELS[current]}` : "Status no seu diário",
    hub: icon(Bookmark),
    items: [
      ...GAME_STATUSES.map<QuickItem>((option) => ({
        key: option,
        label: GAME_STATUS_LABELS[option],
        icon: icon(statusIcons[option]),
        active: option === current,
        hint: option === current ? "atual" : undefined,
      })),
      ...(current ? [{ key: "remove", label: "Remover status", short: "Remover", icon: icon(Trash2) }] : []),
    ],
    onPick: (key) => {
      if (key === "remove") void actions.setStatus(game, null, current);
      else if (key !== current) void actions.setStatus(game, key as GameStatus, current);
    },
  });

  async function vote(club: Club, month: string) {
    const voteMonth = shiftMonth(month, 1);
    const supabase = createClient(club.id);
    const { error } = await supabase
      .from("votes")
      .upsert(
        { club_id: club.id, user_id: userId!, game_id: game.id, vote_month: voteMonth, choice: "would_play" },
        { onConflict: "user_id,game_id,vote_month" },
      );
    if (error) return showError(error);
    void apiFetch("/api/push/voting-threshold", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clubId: club.id, action: "vote-saved", voteMonth, gameId: game.id }),
    }).catch(() => {});
    toast.show({
      message: `“Jogaria” em ${game.title} · ${club.name}`,
      undo: () =>
        void supabase
          .from("votes")
          .delete()
          .eq("user_id", userId!)
          .eq("game_id", game.id)
          .eq("vote_month", voteMonth)
          .then(({ error: undoError }) => undoError && showError(undoError)),
    });
  }

  /** "Jogaria" in the open vote: at once with one club, else a step to pick the club. */
  async function suggest(next: (menu: QuickMenu) => void) {
    if (isDemo) return void toast.show({ message: "A votação fica nos clubes de verdade." });
    // Known already (loaded when the menu opened): the step opens in place, without waiting.
    let open = knownOpenVotes(clubs);
    if (!open)
      try {
        open = await loadOpenVotes(clubs);
      } catch (error) {
        return showError(error);
      }
    if (!open.length) return void toast.show({ message: "Nenhum dos seus clubes está com votação aberta." });
    if (open.length === 1) return void vote(open[0].club, open[0].month);
    next({
      shape: "full",
      title: "Jogaria em qual clube?",
      hub: icon(ThumbsUp),
      items: open.slice(0, 8).map(({ club }) => ({
        key: club.id,
        label: club.name,
        icon: <ClubMark club={club} className="size-6 text-[0.5625rem]" />,
      })),
      onPick: (key) => {
        const target = open!.find((item) => item.club.id === key);
        if (target) void vote(target.club, target.month);
      },
    });
  }

  const spec = (): QuickMenu => {
    // Which clubs have an open vote: usually known before a pick, so "Votação" answers at once.
    if (clubs.length && !isDemo) void loadOpenVotes(clubs).catch(() => undefined);
    const StatusIcon = status ? statusIcons[status] : Bookmark;
    return {
      shape: "full",
      title: game.title,
      hub: <Hub game={game} />,
      items: [
        { key: "log", label: "Registrar", icon: icon(NotebookPen) },
        {
          key: "status",
          label: "Status",
          hint: status ? GAME_STATUS_LABELS[status] : undefined,
          icon: icon(StatusIcon),
          active: Boolean(status),
        },
        {
          key: "favorite",
          label: favorite ? "Remover dos favoritos" : "Favoritar",
          short: "Favorito",
          icon: icon(Heart, { fill: favorite }),
          active: favorite,
        },
        { key: "list", label: "Adicionar a uma lista", short: "Lista", icon: icon(ListPlus) },
        ...(clubs.length
          ? [{ key: "vote", label: "Jogaria na votação", short: "Votação", icon: icon(ThumbsUp) }]
          : []),
      ],
      onPick: (key, next) => {
        if (key === "log") openGameSheet("log", game);
        else if (key === "list") openGameSheet("list", game);
        else if (key === "status") next(statusMenu(status));
        else if (key === "favorite") {
          const next = !favorite;
          void actions.setFavorite(game, next).then((saved) => {
            if (saved) void patchQuery<boolean>(cacheKey(diaryKeys.favorite(game.id)), () => next);
          });
        } else if (key === "vote") void suggest(next);
      },
    };
  };

  const trigger = useQuickMenu(spec, { hold: "wheel", anchor: "pointer", key: "menu" });
  return {
    /** The person's status for the game (null = none). */
    status,
    trigger,
    /** Opens the menu as a list under a button (the card's "…"). */
    openFrom(button: HTMLElement) {
      holdList.openFrom(spec(), button);
    },
  };
}
