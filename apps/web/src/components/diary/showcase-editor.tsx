"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { Check, Heart, Minus, Plus, RotateCcw, Trash2, X } from "lucide-react";
import {
  COVER_COLOR_OPTIONS,
  COVER_CONTRAST_STEP,
  COVER_GAMES_MAX,
  COVER_INTENSITY_STEP,
  COVER_TOOLS,
  COVER_ZOOM_STEP,
  DEFAULT_FRAMING,
  FRAMING_ZOOM_MAX,
  ORIGINAL_COLORS,
  ORIGINAL_SWATCH_COLORS,
  backdropFraming,
  backdropPanelFrame,
  backdropSwatchColor,
  backdropTone,
  backdropToneTints,
  coverAdd,
  coverColorLabel,
  coverEditorLabels,
  coverFollowWhole,
  coverGamesCount,
  coverItemLook,
  coverItemScopeLabel,
  coverLights,
  coverPalette,
  coverPanels,
  coverRemoveLabel,
  coverResetFramingLabel,
  coverRestyle,
  coverStageHint,
  coverStyle,
  coverToSave,
  coverZoomPercent,
  framingAfterZoom,
  framingZoomMin,
  moveLabel,
  profileCoverFollowsFavorites,
  profileLabels,
  sameFraming,
  hasProfileCover,
  type BackdropBand,
  type BackdropFraming,
  type CoverLookPatch,
  type CoverScope,
  type CoverStyle,
  type CoverTool,
} from "@clube-do-jogo/domain";
import { Button, IconButton } from "@/components/ui/button";
import { Notice } from "@/components/ui/form";
import { Poster } from "@/components/ui/poster";
import { Segmented, TabBar } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { Grip, SortableItem, SortableList } from "@/components/ui/sortable";
import { tabIds } from "@/components/ui/tab-swipe";
import type { ProfileCover, ProfileShowcase, ShowcaseGame } from "@clube-do-jogo/data";
import { useCoverTones } from "@/lib/cover-tone";
import { cn } from "@/lib/utils";
import { userErrorMessage } from "@/lib/user-errors";
import { AfterFreshRead } from "./after-fresh-read";
import { ShowcaseStage, useImageSizes } from "./showcase-stage";

const TOOLS_ID = "cover-tools";

function swatchFill(color: string, accent: string): string {
  if (color === ORIGINAL_COLORS)
    return `conic-gradient(${ORIGINAL_SWATCH_COLORS.map((swatch, index) => `${swatch} ${index * 25}% ${(index + 1) * 25}%`).join(", ")})`;
  return backdropSwatchColor(backdropTone(color), accent);
}

function ColorSwatches({ value, accent, onChange }: { value: string; accent: string; onChange: (color: string) => void }) {
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = COVER_COLOR_OPTIONS[(index + step + COVER_COLOR_OPTIONS.length) % COVER_COLOR_OPTIONS.length];
    onChange(next);
    refs.current.get(next)?.focus();
  };
  return (
    <div role="radiogroup" aria-label={coverEditorLabels.colorGroup} className="-mx-1.5 flex flex-wrap">
      {COVER_COLOR_OPTIONS.map((color, index) => {
        const selected = color === value;
        const fill = swatchFill(color, accent);
        return (
          <button
            key={color}
            ref={(el) => {
              if (el) refs.current.set(color, el);
              else refs.current.delete(color);
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={coverColorLabel(color)}
            title={coverColorLabel(color)}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(color)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className="grid size-11 shrink-0 place-items-center rounded-full focus-visible:outline-offset-[-2px]"
          >
            <span
              className="relative grid size-8 place-items-center rounded-full transition-transform duration-150 press:scale-90"
              style={{ background: fill, boxShadow: selected ? undefined : "inset 0 0 0 1px rgb(0 0 0 / 0.18)" }}
            >
              {selected && <span aria-hidden className="absolute inset-[2px] rounded-full border-2 border-[var(--bg)]" />}
              {selected && <Check aria-hidden strokeWidth={3} className="size-4 text-[rgb(255_255_255)] drop-shadow-[0_1px_1px_rgb(0_0_0/0.6)]" />}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function ScopePicker({ scope, title, onChange }: { scope: CoverScope; title: string | null; onChange: (scope: CoverScope) => void }) {
  if (!title) return <p className="mb-2 text-footnote text-label-2">{coverEditorLabels.scopeHint}</p>;
  return (
    <Segmented
      label={coverEditorLabels.scope}
      size="sm"
      value={scope}
      onChange={onChange}
      options={[
        { value: "whole", label: coverEditorLabels.scopeWhole },
        { value: "item", label: <span className="max-w-[12rem] truncate">{coverItemScopeLabel(title)}</span> },
      ]}
      className="mb-3 flex w-full"
    />
  );
}

function LookSlider({ label, value, step, onChange }: { label: string; value: number; step: number; onChange: (value: number) => void }) {
  return (
    <label className="flex min-h-11 items-center gap-3">
      <span className="w-[5.5rem] shrink-0 text-footnote text-label-2">{label}</span>
      <input
        type="range"
        min={0}
        max={100}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="min-w-0 flex-1 accent-[var(--accent)]"
      />
      <span className="tabular w-10 shrink-0 text-right text-footnote text-label-2">{value}%</span>
    </label>
  );
}

function FollowWhole({ visible, onClick }: { visible: boolean; onClick: () => void }) {
  if (!visible) return null;
  return (
    <Button variant="plain" size="sm" className="mt-1 -ml-3" onClick={onClick}>
      <RotateCcw aria-hidden />
      {coverEditorLabels.followWhole}
    </Button>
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
  initial: ProfileShowcase;
  onSave: (showcase: ProfileCover) => Promise<void>;
  onRestore: () => Promise<void>;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [tool, setTool] = useState<CoverTool>("games");
  const [games, setGames] = useState(startingGames);
  const [style, setStyle] = useState<CoverStyle>(() => coverStyle(initial));
  const [framing, setFraming] = useState<Record<string, BackdropFraming>>(() =>
    Object.fromEntries(startingGames.map((game) => [game.id, backdropFraming(initial.framing, game.id)])),
  );
  const [cuts, setCuts] = useState(initial.cuts);
  const [selected, setSelected] = useState<string | null>(null);
  const [scope, setScope] = useState<CoverScope>("item");
  const [band, setBand] = useState<BackdropBand | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const palette = useMemo(() => coverPalette(initial.theme), [initial.theme]);
  const stored = useMemo(() => coverLights(initial.framing), [initial.framing]);
  const [opening] = useState(() => JSON.stringify(coverToSave({ games, style, framing, cuts })));
  const dirty = JSON.stringify(coverToSave({ games, style, framing, cuts })) !== opening;

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  const byId = new Map([...startingGames, ...options].map((game) => [game.id, game]));
  const chosen = new Set(games.map((game) => game.id));
  const rest = [...byId.values()].filter((game) => !chosen.has(game.id));
  const full = games.length >= COVER_GAMES_MAX;
  const panels = useMemo(() => coverPanels(games, style, framing, stored), [games, style, framing, stored]);
  const tones = useCoverTones(panels.map((panel) => panel.url));
  const sizes = useImageSizes(panels.map((panel) => panel.url));
  const currentIndex = panels.findIndex((panel) => panel.id === selected);
  const current = currentIndex >= 0 ? panels[currentIndex] : null;
  const active: CoverScope = current ? scope : "whole";
  const look = coverItemLook(style, active === "item" ? selected : null);
  const itemLook = current ? style.items[current.id] : undefined;
  const tints = look.color !== ORIGINAL_COLORS && backdropToneTints(backdropTone(look.color));
  const frame = current && band ? backdropPanelFrame(band, currentIndex) : null;
  const image = current ? (sizes[current.url] ?? null) : null;

  const select = useCallback((id: string | null) => {
    setSelected(id);
    if (id) setScope("item");
  }, []);
  const reframe = useCallback((id: string, value: BackdropFraming) => setFraming((map) => ({ ...map, [id]: value })), []);
  const restyle = (change: CoverLookPatch) => setStyle((now) => coverRestyle(now, active, selected, change));
  const remove = (id: string) => {
    setGames((list) => list.filter((game) => game.id !== id));
    setSelected((now) => (now === id ? null : now));
  };
  const add = (game: ShowcaseGame) => {
    if (full) return;
    setGames((list) => coverAdd(list, game));
    if (game.image_url?.trim()) select(game.id);
  };
  const zoomBy = (factor: number) => {
    if (!current || !frame) return;
    reframe(current.id, framingAfterZoom(current.framing, current.framing.zoom * factor, { x: frame.width / 2, y: frame.height / 2 }, frame, image));
  };

  async function submit(action: () => Promise<void>) {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      await action();
    } catch (cause) {
      setError(userErrorMessage(cause, coverEditorLabels.saveFailed));
      setSaving(false);
    }
  }
  const save = async () => {
    if (!dirty) return;
    const lights = { ...stored };
    panels.forEach((panel, index) => {
      const luminance = tones[index]?.luminance;
      if (typeof luminance === "number") lights[panel.id] = luminance;
    });
    await submit(() => onSave(coverToSave({ games, style, framing, cuts, lights })));
  };
  const restore = () => submit(onRestore);
  const ids = tabIds(TOOLS_ID, tool);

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
      <div className="sticky top-0 z-30 -mx-4 bg-bg shadow-[0_0.5px_0_var(--separator)]">
        <ShowcaseStage
          panels={panels}
          seed={seed}
          cuts={cuts}
          whole={style.whole}
          palette={palette}
          selected={selected}
          frameRef={frameRef}
          identity={identity}
          onSelect={select}
          onFraming={reframe}
          onCuts={setCuts}
          onBand={setBand}
        />
        <div className="px-4 pb-2 pt-3">
          <TabBar id={TOOLS_ID} label={coverEditorLabels.tools} value={tool} onChange={setTool} options={COVER_TOOLS} className="flex w-full" />
        </div>
      </div>

      <section role="tabpanel" id={ids.panel} aria-labelledby={ids.tab} className="min-h-[15rem] pt-3">
        {tool === "games" && (
          <>
            <h3 className="list-title mb-1.5 px-4">
              {coverEditorLabels.games} <span className="tabular">{coverGamesCount(games.length)}</span>
            </h3>
            {profileCoverFollowsFavorites(initial) && <p className="list-note mb-2 px-4 text-footnote text-label-2">{coverEditorLabels.followsFavorites}</p>}
            <div className="mb-3 flex flex-wrap gap-2 empty:hidden sm:ml-4">
              {!games.length && suggested.length > 0 && (
                <Button variant="tinted" size="sm" disabled={saving} onClick={() => setGames(suggested)}>
                  <Heart aria-hidden />
                  {coverEditorLabels.useFavorites}
                </Button>
              )}
              {hasProfileCover(initial) && (
                <Button variant="tinted" size="sm" disabled={saving} onClick={() => void restore()}>
                  <RotateCcw aria-hidden />
                  {coverEditorLabels.restore}
                </Button>
              )}
            </div>
            {games.length > 0 && (
              <SortableList
                items={games.map((game) => game.id)}
                nameOf={(id) => byId.get(id)?.title ?? ""}
                onCommit={(order) => setGames(order.flatMap((id) => byId.get(id) ?? []))}
                className="card divide-y divide-separator"
              >
                {(id) => {
                  const game = byId.get(id);
                  if (!game) return null;
                  const on = selected === id;
                  const framed = Boolean(game.image_url?.trim());
                  return (
                    <SortableItem key={id} id={id} className={cn("flex min-h-[3.75rem] items-center pr-1", on && "bg-fill-4")}>
                      {(handle) => (
                        <>
                          <button
                            type="button"
                            disabled={!framed}
                            aria-pressed={on}
                            onClick={() => select(on ? null : id)}
                            className="flex min-h-[3.75rem] min-w-0 flex-1 items-center gap-3 rounded-control py-2 pl-4 text-left focus-visible:outline-offset-[-2px] disabled:cursor-default"
                          >
                            <Poster src={game.image_url} title={game.title} thumb className="w-9" />
                            <span className={cn("min-w-0 flex-1 truncate text-body", on ? "font-medium text-accent-text" : "text-label")}>{game.title}</span>
                          </button>
                          <IconButton label={coverRemoveLabel(game.title)} variant="plain" onClick={() => remove(id)}>
                            <X />
                          </IconButton>
                          <Grip label={moveLabel(game.title)} handle={handle} />
                        </>
                      )}
                    </SortableItem>
                  );
                }}
              </SortableList>
            )}
            {rest.length > 0 && (
              <>
                <p className="list-note mb-1.5 mt-4 px-4 text-footnote text-label-2">{full ? coverEditorLabels.full : coverEditorLabels.pick}</p>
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
                        <span className="sr-only">{coverEditorLabels.addToCover}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {!byId.size && <p className="list-note px-4 text-subhead text-label-2">{coverEditorLabels.noGames}</p>}
          </>
        )}

        {tool === "color" && (
          <>
            <ScopePicker scope={active} title={current?.title ?? null} onChange={setScope} />
            <ColorSwatches value={look.color} accent={palette.accent} onChange={(color) => restyle({ color })} />
            {tints && <LookSlider label={coverEditorLabels.intensity} value={look.intensity} step={COVER_INTENSITY_STEP} onChange={(intensity) => restyle({ intensity })} />}
            <FollowWhole
              visible={active === "item" && (itemLook?.color !== undefined || itemLook?.intensity !== undefined)}
              onClick={() => current && setStyle((now) => coverFollowWhole(now, current.id, ["color", "intensity"]))}
            />
          </>
        )}

        {tool === "contrast" && (
          <>
            <ScopePicker scope={active} title={current?.title ?? null} onChange={setScope} />
            <LookSlider label={coverEditorLabels.contrast} value={look.contrast} step={COVER_CONTRAST_STEP} onChange={(contrast) => restyle({ contrast })} />
            <div aria-hidden className="flex justify-between pl-[6.25rem] pr-[3.25rem] text-caption text-label-2">
              <span>{coverEditorLabels.contrastSoft}</span>
              <span>{coverEditorLabels.contrastStrong}</span>
            </div>
            <FollowWhole visible={active === "item" && itemLook?.contrast !== undefined} onClick={() => current && setStyle((now) => coverFollowWhole(now, current.id, ["contrast"]))} />
          </>
        )}

        {tool === "frame" && (
          <>
            {current && frame ? (
              <>
                <p className="mb-1 truncate text-subhead font-medium text-label">{current.title}</p>
                <div className="flex min-h-12 items-center gap-1">
                  <IconButton label={coverEditorLabels.zoomOut} disabled={current.framing.zoom <= framingZoomMin(frame, image)} onClick={() => zoomBy(1 / COVER_ZOOM_STEP)}>
                    <Minus />
                  </IconButton>
                  <span className="tabular w-14 text-center text-subhead text-label">{coverZoomPercent(current.framing.zoom)}</span>
                  <IconButton label={coverEditorLabels.zoomIn} disabled={current.framing.zoom >= FRAMING_ZOOM_MAX} onClick={() => zoomBy(COVER_ZOOM_STEP)}>
                    <Plus />
                  </IconButton>
                  <span className="flex-1" />
                  <IconButton
                    label={coverResetFramingLabel(current.title)}
                    variant="plain"
                    disabled={sameFraming(current.framing, DEFAULT_FRAMING)}
                    onClick={() => reframe(current.id, DEFAULT_FRAMING)}
                  >
                    <RotateCcw />
                  </IconButton>
                  <IconButton label={coverRemoveLabel(current.title)} variant="plain" onClick={() => remove(current.id)}>
                    <Trash2 />
                  </IconButton>
                </div>
                <p className="mt-2 text-footnote text-label-2">{coverStageHint(panels.length)}</p>
              </>
            ) : (
              <p className="text-footnote text-label-2">{panels.length ? coverEditorLabels.frameHint : coverStageHint(0)}</p>
            )}
            {cuts && panels.length > 1 && (
              <Button variant="plain" size="sm" className="mt-2 -ml-3" onClick={() => setCuts(null)}>
                <RotateCcw aria-hidden />
                {coverEditorLabels.autoCuts}
              </Button>
            )}
          </>
        )}
      </section>

      <div className="sticky -bottom-5 z-30 -mx-4 -mb-5 mt-6 bg-bg px-4 pb-5 pt-3 shadow-[0_-0.5px_0_var(--separator)]">
        {error && (
          <Notice tone="error" className="mb-3">
            {error}
          </Notice>
        )}
        <Button type="submit" block loading={saving} disabled={!dirty}>
          {coverEditorLabels.save}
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
  showcase: ProfileShowcase | undefined;
  read: () => Promise<boolean>;
  onSave: (showcase: ProfileCover) => Promise<void>;
  onRestore: () => Promise<void>;
}) {
  const [dirty, setDirty] = useState(false);
  return (
    <Sheet
      open={open}
      dirty={dirty}
      onOpenChange={(next) => {
        if (!next) setDirty(false);
        onOpenChange(next);
      }}
      title={profileLabels.editCover}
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
  );
}
