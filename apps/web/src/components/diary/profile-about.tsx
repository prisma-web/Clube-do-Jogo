"use client";

import { useState } from "react";
import { averageRatingNote, collapsedTiles, consoleLabels, profileLabels, SHOW_LESS, showMoreLabel, formatAverageRating, isFinishedStatus, latestPerGame, profileGenreLabel, profileHighlights, type ProfileGenre } from "@clube-do-jogo/domain";
import { Star } from "lucide-react";
import { Chip } from "@/components/ui/chip";
import { ConsoleIcon } from "@/components/ui/console-icon";
import { Poster } from "@/components/ui/poster";
import { useDesktop } from "@/hooks/use-desktop";
import { useRatingScale } from "@/hooks/use-rating-scale";
import type { UserPlatform } from "@/lib/types";
import { useDiaryLogs, useProfileStats } from "./profile-diary-sections";
import { personal } from "./scope";

const FINISHED_COVERS = 4;

export const ProfileFinished = personal(function ProfileFinished({ profileId }: { profileId: string }) {
  const stats = useProfileStats(profileId);
  const diary = useDiaryLogs(profileId);
  const [scale] = useRatingScale();
  if (!stats.data?.visible) return null;
  const { finished } = profileHighlights(stats.data);
  const average = stats.data.average_rating;
  if (!finished) return null;
  const covers = latestPerGame((diary.data?.entries ?? []).filter((entry) => isFinishedStatus(entry.status_after)))
    .filter((entry) => entry.game.image_url)
    .slice(0, FINISHED_COVERS);
  return (
    <section aria-label={profileLabels.finished} className="card mx-auto flex min-h-16 w-full max-w-md items-center gap-3 px-4 py-2">
      <span className="font-display tabular text-large-title leading-none text-label">{finished.value}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-subhead font-medium text-label">{finished.label}</span>
        {average !== null && (
          <span className="tabular flex items-center gap-1 text-footnote text-label-2">
            <Star aria-hidden className="size-3 fill-current text-accent-text" strokeWidth={0} />
            {averageRatingNote(formatAverageRating(average, scale))}
          </span>
        )}
      </span>
      <span className="flex shrink-0 -space-x-2.5">
        {covers.map((entry) => (
          <Poster key={entry.id} src={entry.game.image_url} title={entry.game.title} gameId={entry.game.id} thumb className="w-9 shadow-[0_0_0_2px_var(--bg-2)]" />
        ))}
      </span>
    </section>
  );
});

function Chips({ title, showLessLabel, items }: { title: string; showLessLabel: string; items: ReadonlyArray<{ key: string | number; label: string }> }) {
  const [open, setOpen] = useState(false);
  if (!items.length) return null;
  const { count, toggle } = collapsedTiles(items.length, open);
  return (
    <section aria-label={title} className="min-w-0 flex-1 basis-72">
      <h2 className="text-title3 text-label">{title}</h2>
      <ul className="mt-2.5 flex flex-wrap gap-2">
        {items.slice(0, count).map((item) => (
          <li key={item.key} className="inline-flex h-9 items-center rounded-button bg-fill-3 px-3.5 text-subhead text-label">
            {item.label}
          </li>
        ))}
        {toggle && (
          <li>
            <Chip
              aria-label={toggle.kind === "more" ? showMoreLabel(toggle.rest) : showLessLabel}
              aria-expanded={toggle.kind === "less"}
              onClick={() => setOpen(toggle.kind === "more")}
            >
              {toggle.kind === "more" ? `+${toggle.rest}` : SHOW_LESS}
            </Chip>
          </li>
        )}
      </ul>
    </section>
  );
}

function Consoles({ platforms }: { platforms: readonly UserPlatform[] }) {
  const [open, setOpen] = useState(false);
  if (!platforms.length) return null;
  const { count, toggle } = collapsedTiles(platforms.length, open);
  return (
    <section aria-label={profileLabels.consoles} className="min-w-0 flex-1 basis-72">
      <h2 className="text-title3 text-label">{profileLabels.consoles}</h2>
      <ul className="mt-2.5 grid grid-cols-2 gap-2 min-[480px]:grid-cols-3" data-console-tiles>
        {platforms.slice(0, count).map((item) => (
          <li key={item.igdb_platform_id} className="flex min-h-14 min-w-0 items-center gap-2 rounded-card bg-fill-4 px-2.5 py-2 text-label">
            <ConsoleIcon platform={item} className="size-5" />
            <span className="line-clamp-2 min-w-0 text-subhead leading-tight [overflow-wrap:anywhere]">{item.name}</span>
          </li>
        ))}
        {toggle && (
          <li className="flex">
            <button
              type="button"
              aria-label={toggle.kind === "more" ? showMoreLabel(toggle.rest) : consoleLabels.showLessA11y}
              aria-expanded={toggle.kind === "less"}
              onClick={() => setOpen(toggle.kind === "more")}
              className="flex min-h-14 flex-1 items-center justify-center rounded-card border border-dashed border-separator px-3 text-subhead font-semibold text-label-2 transition-colors hover:bg-fill-4"
            >
              {toggle.kind === "more" ? `+${toggle.rest}` : SHOW_LESS}
            </button>
          </li>
        )}
      </ul>
    </section>
  );
}

const DESKTOP_TASTES = 10;

function TasteRow({ genres, platforms }: { genres: readonly ProfileGenre[]; platforms: readonly UserPlatform[] }) {
  const [open, setOpen] = useState(false);
  const items = [
    ...genres.map((key) => ({ key, label: profileGenreLabel(key), platform: null })),
    ...platforms.map((platform) => ({ key: String(platform.igdb_platform_id), label: platform.name, platform })),
  ];
  const { count, toggle } = collapsedTiles(items.length, open, DESKTOP_TASTES);
  return (
    <ul aria-label={profileLabels.tastes} className="mx-auto flex max-w-4xl flex-wrap justify-center gap-2">
      {items.slice(0, count).map(({ key, label, platform }) => (
        <li key={key} className="inline-flex h-9 items-center gap-2 rounded-button bg-fill-3 px-3.5 text-subhead text-label">
          {platform && <ConsoleIcon platform={platform} className="size-4" />}
          {label}
        </li>
      ))}
      {toggle && (
        <li>
          <Chip
            aria-label={toggle.kind === "more" ? showMoreLabel(toggle.rest) : SHOW_LESS}
            aria-expanded={toggle.kind === "less"}
            onClick={() => setOpen(toggle.kind === "more")}
          >
            {toggle.kind === "more" ? `+${toggle.rest}` : SHOW_LESS}
          </Chip>
        </li>
      )}
    </ul>
  );
}

export function ProfileTastes({ genres, platforms }: { genres: readonly ProfileGenre[]; platforms: readonly UserPlatform[] }) {
  const desktop = useDesktop();
  if (!genres.length && !platforms.length) return null;
  if (desktop) return <TasteRow genres={genres} platforms={platforms} />;
  return (
    <div className="flex flex-wrap gap-x-8 gap-y-6">
      <Chips title={profileLabels.genres} showLessLabel={profileLabels.genresShowLess} items={genres.map((key) => ({ key, label: profileGenreLabel(key) }))} />
      <Consoles platforms={platforms} />
    </div>
  );
}
