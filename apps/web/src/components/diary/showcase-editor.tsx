"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { Check, Heart, Plus, RotateCcw, X } from "lucide-react";
import {
  BACKDROP_TONES,
  backdropFraming,
  backdropIntensity,
  backdropTone,
  backdropToneColor,
  backdropToneTints,
  profileCoverFollowsFavorites,
  profileCoverTone,
  DEFAULT_BACKDROP_INTENSITY,
  DEFAULT_FRAMING,
  framingToStore,
  hasProfileCover,
  type BackdropFraming,
  type BackdropTone,
} from "@clube-do-jogo/domain";
import { Button, IconButton } from "@/components/ui/button";
import { Notice } from "@/components/ui/form";
import { Poster } from "@/components/ui/poster";
import { Sheet } from "@/components/ui/sheet";
import { Grip, useSortable } from "@/components/ui/sortable";
import type { ProfileCover, ShowcaseGame } from "@clube-do-jogo/data";
import { cn } from "@/lib/utils";
import { userErrorMessage } from "@/lib/user-errors";
import { AfterFreshRead } from "./after-fresh-read";
import { ShowcaseStage, type StagePanel } from "./showcase-stage";

const BACKDROP_MAX = 5;

const swatchColor = (tone: BackdropTone) => backdropToneColor(tone, "var(--accent)", 0.92 * tone.depth);

function showcaseOf(
  games: readonly ShowcaseGame[],
  tone: string,
  intensity: number,
  framing: Readonly<Record<string, BackdropFraming>>,
  cuts: number[] | null,
): ProfileCover {
  const ids = games.map((game) => game.id);
  return {
    gameIds: ids,
    games: [...games],
    tone,
    intensity: intensity === DEFAULT_BACKDROP_INTENSITY ? null : intensity,
    framing: framingToStore(framing, ids),
    cuts: ids.length ? cuts : null,
  };
}

function ToneSwatches({ value, onChange }: { value: string; onChange: (key: string) => void }) {
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = BACKDROP_TONES[(index + step + BACKDROP_TONES.length) % BACKDROP_TONES.length];
    onChange(next.key);
    refs.current.get(next.key)?.focus();
  };
  return (
    <div
      role="radiogroup"
      aria-label="Cor do fundo"
      className="-mx-4 flex overflow-x-auto px-2.5 [scrollbar-width:none] sm:flex-wrap [&::-webkit-scrollbar]:hidden"
    >
      {BACKDROP_TONES.map((option, index) => {
        const selected = option.key === value;
        const color = swatchColor(option);
        return (
          <button
            key={option.key}
            ref={(el) => {
              if (el) refs.current.set(option.key, el);
              else refs.current.delete(option.key);
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={option.label}
            title={option.label}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.key)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className="grid size-11 shrink-0 place-items-center rounded-full focus-visible:outline-offset-[-2px]"
          >
            <span
              className="grid size-8 place-items-center rounded-full transition-transform duration-150 press:scale-90"
              style={{
                background: color,
                boxShadow: selected
                  ? `inset 0 0 0 2px ${color}, inset 0 0 0 4px var(--bg)`
                  : "inset 0 0 0 1px rgb(0 0 0 / 0.18)",
              }}
            >
              {selected && <Check aria-hidden strokeWidth={3} className="size-4 text-[rgb(255_255_255)] drop-shadow-[0_1px_1px_rgb(0_0_0/0.6)]" />}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Editor({
  seed,
  frameRef,
  identity,
  startingGames,
  suggested,
  options,
  initial,
  onSave,
  onRestore,
  onDirtyChange,
}: {
  seed: string;
  frameRef?: RefObject<HTMLElement | null>;
  identity: ReactNode;
  startingGames: readonly ShowcaseGame[];
  suggested: readonly ShowcaseGame[];
  options: readonly ShowcaseGame[];
  initial: ProfileCover;
  onSave: (showcase: ProfileCover) => Promise<void>;
  onRestore: () => Promise<void>;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [games, setGames] = useState(startingGames);
  const [tone, setTone] = useState(profileCoverTone(initial).key);
  const [intensity, setIntensity] = useState(backdropIntensity(initial.intensity));
  const [framing, setFraming] = useState<Record<string, BackdropFraming>>(() =>
    Object.fromEntries(startingGames.map((game) => [game.id, backdropFraming(initial.framing, game.id)])),
  );
  const [cuts, setCuts] = useState(initial.cuts);
  const [selected, setSelected] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [opening] = useState(() => JSON.stringify(showcaseOf(games, tone, intensity, framing, cuts)));
  const next = showcaseOf(games, tone, intensity, framing, cuts);
  const dirty = JSON.stringify(next) !== opening;

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  const byId = new Map([...startingGames, ...options].map((game) => [game.id, game]));
  const chosen = new Set(games.map((game) => game.id));
  const rest = [...byId.values()].filter((game) => !chosen.has(game.id));
  const full = games.length >= BACKDROP_MAX;
  const currentTone = backdropTone(tone);
  const sort = useSortable({
    items: games.map((game) => game.id),
    onCommit: (order) => setGames(order.flatMap((id) => byId.get(id) ?? [])),
  });
  const panels: StagePanel[] = games.flatMap((game) => {
    const url = game.image_url?.trim();
    return url ? [{ id: game.id, title: game.title, url, framing: framing[game.id] ?? DEFAULT_FRAMING }] : [];
  });

  const remove = (id: string) => {
    setGames((list) => list.filter((game) => game.id !== id));
    setSelected((current) => (current === id ? null : current));
  };
  const add = (game: ShowcaseGame) => {
    if (full) return;
    setGames((list) => [...list, game].slice(0, BACKDROP_MAX));
    if (game.image_url?.trim()) setSelected(game.id);
  };

  async function submit(action: () => Promise<void>) {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      await action();
    } catch (cause) {
      setError(userErrorMessage(cause, "Não foi possível salvar. Tente de novo."));
      setSaving(false);
    }
  }
  const save = async () => {
    if (dirty) await submit(() => onSave(next));
  };
  const restore = () => submit(onRestore);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      onKeyDown={(event) => {
        const target = event.target as HTMLElement;
        if (event.key === "Enter" && target instanceof HTMLInputElement && target.type === "range") {
          event.preventDefault();
          void save();
        }
      }}
    >
      <ShowcaseStage
        panels={panels}
        seed={seed}
        cuts={cuts}
        tone={currentTone}
        intensity={intensity}
        selected={selected}
        frameRef={frameRef}
        identity={identity}
        onSelect={setSelected}
        onFraming={(id, value) => setFraming((map) => ({ ...map, [id]: value }))}
        onCuts={setCuts}
        onRemove={remove}
      />

      <section className="mt-5">
        <h3 className="list-title mb-1.5 px-4">
          Jogos no fundo{" "}
          <span className="tabular">
            {games.length}/{BACKDROP_MAX}
          </span>
        </h3>
        {profileCoverFollowsFavorites(initial) && (
          <p className="list-note mb-2 px-4 text-footnote text-label-2">Acompanha seus favoritos até você mudar algo aqui.</p>
        )}
        <div className="mb-3 flex flex-wrap gap-2 empty:hidden sm:ml-4">
          {!games.length && suggested.length > 0 && (
            <Button variant="tinted" size="sm" disabled={saving} onClick={() => setGames(suggested)}>
              <Heart aria-hidden />
              Usar meus favoritos
            </Button>
          )}
          {hasProfileCover(initial) && (
            <Button variant="tinted" size="sm" disabled={saving} onClick={() => void restore()}>
              <RotateCcw aria-hidden />
              Voltar à capa padrão
            </Button>
          )}
        </div>
        {games.length > 0 && (
          <ol className={cn("card relative divide-y divide-separator", sort.draggingId ? "overflow-visible" : "overflow-hidden")}>
            {sort.render((id) => {
              const game = byId.get(id);
              if (!game) return null;
              const active = selected === id;
              const framed = Boolean(game.image_url?.trim());
              return (
                <li key={id} ref={sort.itemRef(id)} className={cn("flex min-h-[3.75rem] items-center pr-1", active && "bg-fill-4")}>
                  <button
                    type="button"
                    disabled={!framed}
                    aria-pressed={active}
                    onClick={() => setSelected(active ? null : id)}
                    className="flex min-h-[3.75rem] min-w-0 flex-1 items-center gap-3 rounded-control py-2 pl-4 text-left focus-visible:outline-offset-[-2px] disabled:cursor-default"
                  >
                    <Poster src={game.image_url} title={game.title} thumb className="w-9" />
                    <span className={cn("min-w-0 flex-1 truncate text-body", active ? "font-medium text-accent-text" : "text-label")}>
                      {game.title}
                    </span>
                  </button>
                  <IconButton label={`Tirar ${game.title} do fundo`} variant="plain" onClick={() => remove(id)}>
                    <X />
                  </IconButton>
                  <Grip label={`Mover ${game.title}`} handle={sort.handle(id)} />
                </li>
              );
            }, "li")}
          </ol>
        )}
        {rest.length > 0 && (
          <>
            <p className="list-note mb-1.5 mt-4 px-4 text-footnote text-label-2">
              {full ? "O fundo tem até 5 jogos. Tire um para pôr outro." : "Toque num jogo para pôr no fundo."}
            </p>
            <ul className="card divide-y divide-separator overflow-hidden">
              {rest.map((game) => (
                <li key={game.id}>
                  <button
                    type="button"
                    disabled={full}
                    onClick={() => add(game)}
                    className="flex min-h-[3.5rem] w-full items-center gap-3 px-4 py-1.5 text-left transition-colors hover:bg-fill-4 focus-visible:outline-offset-[-2px] disabled:opacity-70"
                  >
                    <Poster src={game.image_url} title={game.title} thumb className="w-8" />
                    <span className="min-w-0 flex-1 truncate text-body text-label-2">{game.title}</span>
                    <Plus aria-hidden className="size-5 shrink-0 text-accent-text" />
                    <span className="sr-only">Pôr no fundo</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {!byId.size && <p className="list-note px-4 text-subhead text-label-2">Marque jogos com ♥ para usá-los no fundo.</p>}
      </section>

      <section className="mt-6">
        <h3 className="list-title mb-1 px-4">
          Cor · {currentTone.label}
        </h3>
        <ToneSwatches value={tone} onChange={setTone} />
        {backdropToneTints(currentTone) && (
          <label className="mt-1 flex min-h-11 items-center gap-3 px-1">
            <span className="shrink-0 text-footnote text-label-2">Intensidade</span>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={intensity}
              onChange={(event) => setIntensity(Number(event.target.value))}
              className="min-w-0 flex-1 accent-[var(--accent)]"
            />
            <span className="tabular w-10 shrink-0 text-right text-footnote text-label-2">{intensity}%</span>
          </label>
        )}
      </section>

      <div className="sticky -bottom-5 z-30 -mx-4 -mb-5 mt-6 bg-bg px-4 pb-5 pt-3 shadow-[0_-0.5px_0_var(--separator)]">
        {error && (
          <Notice tone="error" className="mb-3">
            {error}
          </Notice>
        )}
        <Button type="submit" block loading={saving} disabled={!dirty}>
          Salvar capa
        </Button>
      </div>
    </form>
  );
}

export function ShowcaseEditor({
  open,
  onOpenChange,
  seed,
  frameRef,
  identity,
  games,
  suggested,
  options,
  showcase,
  read,
  onSave,
  onRestore,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  seed: string;
  frameRef?: RefObject<HTMLElement | null>;
  identity: ReactNode;
  games: readonly ShowcaseGame[];
  suggested: readonly ShowcaseGame[];
  options: readonly ShowcaseGame[] | undefined;
  showcase: ProfileCover | undefined;
  read: () => Promise<boolean>;
  onSave: (showcase: ProfileCover) => Promise<void>;
  onRestore: () => Promise<void>;
}) {
  const [dirty, setDirty] = useState(false);
  return (
    <>
      <Sheet
        open={open}
        dirty={dirty}
        onOpenChange={(next) => {
          if (!next) setDirty(false);
          onOpenChange(next);
        }}
        title="Editar capa"
        className="sm:w-[min(720px,calc(100vw-2rem))]"
      >
        <AfterFreshRead read={read}>
          {options && showcase && (
            <Editor
              seed={seed}
              frameRef={frameRef}
              identity={identity}
              startingGames={games}
              suggested={suggested}
              options={options}
              initial={showcase}
              onSave={onSave}
              onRestore={onRestore}
              onDirtyChange={setDirty}
            />
          )}
        </AfterFreshRead>
      </Sheet>
    </>
  );
}
