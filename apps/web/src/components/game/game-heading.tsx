export const gamePosterClass =
  "w-[6.5rem] shrink-0 self-start overflow-hidden rounded-[calc(var(--r-card)-4px)] shadow-[0_10px_30px_rgb(0_0_0/0.45)] ring-1 ring-[rgb(255_255_255/0.08)] sm:w-32";

export const gameGridClass =
  "relative mx-auto max-w-3xl";

export function GameHeading({
  poster,
  title,
  badge,
  meta,
  status,
}: {
  poster: React.ReactNode;
  title: string;
  badge?: React.ReactNode;
  meta?: React.ReactNode;
  status?: React.ReactNode;
}) {
  return (
    <header className="relative -mt-16 flex items-end gap-4 sm:-mt-20">
      {poster}
      <div className="min-w-0 flex-1 pb-0.5">
        <h1 className="font-display text-title2 text-label [overflow-wrap:anywhere] sm:text-title1">{title}</h1>
        {badge}
        <p className="mt-1 flex min-h-5 flex-wrap items-center gap-x-2 text-subhead text-label-2">{meta}</p>
        {status}
      </div>
    </header>
  );
}
