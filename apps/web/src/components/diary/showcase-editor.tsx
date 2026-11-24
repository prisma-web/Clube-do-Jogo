"use client";

import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, Crop, Plus, RotateCcw, X } from "lucide-react";
import {
  BACKDROP_TONES,
  backdropFraming,
  backdropGames,
  backdropTone,
  backdropIntensity,
  DEFAULT_BACKDROP_INTENSITY,
  DEFAULT_BACKDROP_TONE,
  DEFAULT_FRAMING,
  FRAMING_ZOOM_MAX,
  FRAMING_ZOOM_MIN,
  framingToStore,
  type BackdropFraming,
} from "@clube-do-jogo/domain";
import { Button, IconButton } from "@/components/ui/button";
import { Notice } from "@/components/ui/form";
import { Poster } from "@/components/ui/poster";
import { Sheet } from "@/components/ui/sheet";
import type { DiaryGame } from "@/lib/diary";
import type { ProfileShowcase } from "@/lib/profile-showcase";
import { cn } from "@/lib/utils";
import { userErrorMessage } from "@/lib/user-errors";
import { ProfileBackdrop } from "./profile-backdrop";

const BACKDROP_MAX = 5;
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/**
 * How one cover sits in its backdrop panel: drag the picture (or use the arrow keys) to choose the
 * part that shows, the slider zooms in, "Redefinir" goes back to the automatic framing. The panel
 * here is in full color so the person sees what they are framing; the backdrop above shows the result.
 */
function FramingControl({
  url,
  title,
  value,
  onChange,
}: {
  url: string;
  title: string;
  value: BackdropFraming;
  onChange: (value: BackdropFraming) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const focus = `${value.x * 100}% ${value.y * 100}%`;
  const pan = (dx: number, dy: number) => onChange({ ...value, x: clamp01(value.x + dx), y: clamp01(value.y + dy) });
  return (
    <div className="flex items-center gap-4 px-4 pb-4 pt-1">
      <div
        ref={box}
        role="group"
        tabIndex={0}
        aria-label={`Enquadramento de ${title}. Arraste ou use as setas para mover.`}
        className="relative aspect-[3/4] w-28 shrink-0 cursor-grab touch-none overflow-hidden rounded-[10px] bg-fill-3 outline-none ring-accent focus-visible:ring-2 active:cursor-grabbing"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { x: value.x, y: value.y, px: event.clientX, py: event.clientY };
        }}
        onPointerMove={(event) => {
          const start = drag.current;
          const rect = box.current?.getBoundingClientRect();
          if (!start || !rect) return;
          // Dragging the picture right shows more of its left side: the focal point moves left.
          const speed = 1.6 / value.zoom;
          onChange({
            ...value,
            x: clamp01(start.x - ((event.clientX - start.px) / rect.width) * speed),
            y: clamp01(start.y - ((event.clientY - start.py) / rect.height) * speed),
          });
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onKeyDown={(event) => {
          const step = 0.05;
          const moves: Record<string, [number, number]> = {
            ArrowLeft: [-step, 0],
            ArrowRight: [step, 0],
            ArrowUp: [0, -step],
            ArrowDown: [0, step],
          };
          const move = moves[event.key];
          if (!move) return;
          event.preventDefault();
          pan(...move);
        }}
      >
        <img
          src={url}
          alt=""
          draggable={false}
          className="pointer-events-none size-full select-none object-cover"
          style={{
            objectPosition: focus,
            transformOrigin: focus,
            transform: `scale(${(1.1 * value.zoom).toFixed(3)})`,
          }}
        />
      </div>
      <div className="min-w-0 flex-1 space-y-3">
        <label className="block">
          <span className="text-footnote text-label-2">Zoom</span>
          <input
            type="range"
            min={FRAMING_ZOOM_MIN}
            max={FRAMING_ZOOM_MAX}
            step={0.05}
            value={value.zoom}
            onChange={(event) => onChange({ ...value, zoom: Number(event.target.value) })}
            className="mt-1 block w-full accent-[var(--accent)]"
          />
        </label>
        <Button variant="gray" size="sm" onClick={() => onChange(DEFAULT_FRAMING)}>
          <RotateCcw aria-hidden />
          Redefinir
        </Button>
      </div>
    </div>
  );
}

function Editor({
  seed,
  favorites,
  highlights,
  initial,
  onSave,
}: {
  seed: string;
  favorites: DiaryGame[];
  highlights: DiaryGame[];
  initial: ProfileShowcase;
  onSave: (showcase: ProfileShowcase) => Promise<void>;
}) {
  const [games, setGames] = useState(() => backdropGames(initial.gameIds, favorites, highlights));
  const [tone, setTone] = useState(backdropTone(initial.tone).key);
  const [intensity, setIntensity] = useState(backdropIntensity(initial.intensity));
  const [framing, setFraming] = useState<Record<string, BackdropFraming>>(() =>
    Object.fromEntries(favorites.map((game) => [game.id, backdropFraming(initial.framing, game.id)])),
  );
  const [framingGame, setFramingGame] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const chosen = new Set(games.map((game) => game.id));
  const rest = favorites.filter((game) => !chosen.has(game.id));
  const move = (index: number, step: -1 | 1) =>
    setGames((list) => {
      const next = [...list];
      [next[index], next[index + step]] = [next[index + step], next[index]];
      return next;
    });
  const panels = games.flatMap((game) => {
    const url = game.image_url?.trim();
    return url ? [{ url, framing: framing[game.id] ?? DEFAULT_FRAMING }] : [];
  });

  async function save() {
    setSaving(true);
    setError("");
    try {
      // The highlights in their own order are the default: store nothing for them.
      const same =
        games.length === highlights.length && games.every((game, index) => game.id === highlights[index]?.id);
      await onSave({
        gameIds: same ? null : games.map((game) => game.id),
        tone: tone === DEFAULT_BACKDROP_TONE ? null : tone,
        intensity: intensity === DEFAULT_BACKDROP_INTENSITY ? null : intensity,
        framing: framingToStore(
          framing,
          games.map((game) => game.id),
        ),
      });
    } catch (cause) {
      setError(userErrorMessage(cause, "Não foi possível salvar. Tente de novo."));
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 pb-2">
      {/* Stays in view while the person scrolls to the colors and the intensity below. */}
      <div className="sticky top-0 z-10 -mx-1 h-32 overflow-hidden rounded-card bg-bg-2 shadow-[0_8px_20px_-12px_rgb(0_0_0/0.6)]">
        {panels.length ? (
          <ProfileBackdrop
            panels={panels}
            seed={seed}
            tone={backdropTone(tone)}
            intensity={intensity}
            className="inset-0"
          />
        ) : (
          <p className="grid h-full place-items-center px-6 text-center text-subhead text-label-2">
            Escolha jogos para o fundo.
          </p>
        )}
      </div>

      <section>
        <h3 className="mb-1.5 px-4 text-footnote font-medium uppercase tracking-wide text-label-2">
          Jogos no fundo{" "}
          <span className="tabular">
            {games.length}/{BACKDROP_MAX}
          </span>
        </h3>
        {games.length > 0 && (
          <ol className="card divide-y divide-separator overflow-hidden">
            {games.map((game, index) => (
              <li key={game.id}>
                <div className="flex min-h-[4rem] items-center gap-1 py-2 pl-4 pr-2">
                  <Poster src={game.image_url} title={game.title} thumb className="mr-2 w-9" />
                  <span className="min-w-0 flex-1 truncate text-body text-label">{game.title}</span>
                  <IconButton
                    label={`Enquadrar ${game.title}`}
                    variant={framingGame === game.id ? "tinted" : "plain"}
                    size="sm"
                    aria-expanded={framingGame === game.id}
                    disabled={!game.image_url?.trim()}
                    onClick={() => setFramingGame((current) => (current === game.id ? null : game.id))}
                  >
                    <Crop />
                  </IconButton>
                  <IconButton
                    label={`Subir ${game.title}`}
                    variant="plain"
                    size="sm"
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp />
                  </IconButton>
                  <IconButton
                    label={`Descer ${game.title}`}
                    variant="plain"
                    size="sm"
                    disabled={index >= games.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown />
                  </IconButton>
                  <IconButton
                    label={`Tirar ${game.title} do fundo`}
                    variant="plain"
                    size="sm"
                    onClick={() => setGames((list) => list.filter((item) => item.id !== game.id))}
                  >
                    <X />
                  </IconButton>
                </div>
                {framingGame === game.id && game.image_url?.trim() && (
                  <FramingControl
                    url={game.image_url.trim()}
                    title={game.title}
                    value={framing[game.id] ?? DEFAULT_FRAMING}
                    onChange={(value) => setFraming((map) => ({ ...map, [game.id]: value }))}
                  />
                )}
              </li>
            ))}
          </ol>
        )}
        {rest.length > 0 && (
          <ul className="card mt-3 divide-y divide-separator overflow-hidden">
            {rest.map((game) => (
              <li key={game.id}>
                <button
                  type="button"
                  disabled={games.length >= BACKDROP_MAX}
                  onClick={() => setGames((list) => [...list, game].slice(0, BACKDROP_MAX))}
                  className="flex min-h-[3.5rem] w-full items-center gap-3 px-4 py-1.5 text-left transition-colors hover:bg-fill-4 disabled:opacity-40"
                >
                  <Poster src={game.image_url} title={game.title} thumb className="w-8" />
                  <span className="min-w-0 flex-1 truncate text-body text-label-2">{game.title}</span>
                  <Plus aria-hidden className="size-5 shrink-0 text-accent-text" />
                  <span className="sr-only">Pôr no fundo</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {!favorites.length && (
          <p className="px-4 text-subhead text-label-2">Marque jogos com ♥ para usá-los no fundo.</p>
        )}
      </section>

      <section>
        <h3 className="mb-2 px-4 text-footnote font-medium uppercase tracking-wide text-label-2">
          Cor · <span className="normal-case tracking-normal">{backdropTone(tone).label}</span>
        </h3>
        <div role="radiogroup" aria-label="Cor do fundo" className="grid grid-cols-6 gap-2.5 px-1 sm:grid-cols-8">
          {BACKDROP_TONES.map((option) => {
            const selected = option.key === tone;
            return (
              <button
                key={option.key}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={option.label}
                title={option.label}
                onClick={() => setTone(option.key)}
                className={cn(
                  "relative grid aspect-square w-full place-items-center rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.18)] transition-transform press:scale-[0.92]",
                  selected && "ring-2 ring-label ring-offset-2 ring-offset-[var(--bg-2)]",
                )}
                style={{
                  background:
                    option.key === "accent"
                      ? "var(--accent)"
                      : `hsl(${option.hue} ${option.saturation}% ${Math.round(46 * option.depth)}%)`,
                }}
              >
                {selected && (
                  <Check
                    aria-hidden
                    className="size-4 text-[rgb(255_255_255)] drop-shadow-[0_1px_1px_rgb(0_0_0/0.6)]"
                  />
                )}
              </button>
            );
          })}
        </div>
        <label className="mt-4 block px-1">
          <span className="flex items-baseline justify-between px-3 text-footnote text-label-2">
            <span>Intensidade da cor</span>
            <span className="tabular">{intensity}%</span>
          </span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={intensity}
            onChange={(event) => setIntensity(Number(event.target.value))}
            className="mt-1.5 block w-full accent-[var(--accent)]"
          />
          <span aria-hidden className="flex justify-between px-1 text-caption text-label-3">
            <span>Cinza</span>
            <span>Forte</span>
          </span>
        </label>
      </section>

      {error && <Notice tone="error">{error}</Notice>}
      <Button block loading={saving} onClick={() => void save()}>
        Salvar vitrine
      </Button>
    </div>
  );
}

/**
 * "Editar vitrine": which favorites the profile backdrop shows and in what order (arrows, no hidden
 * drag gesture), and its one color from the palette, with a live preview of the backdrop on top.
 */
export function ShowcaseEditor({
  open,
  onOpenChange,
  seed,
  favorites,
  highlights,
  showcase,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  seed: string;
  favorites: DiaryGame[] | undefined;
  highlights: DiaryGame[];
  showcase: ProfileShowcase | undefined;
  onSave: (showcase: ProfileShowcase) => Promise<void>;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Editar vitrine">
      {favorites && showcase ? (
        <Editor seed={seed} favorites={favorites} highlights={highlights} initial={showcase} onSave={onSave} />
      ) : (
        <div className="min-h-[24rem]" aria-busy="true" />
      )}
    </Sheet>
  );
}
