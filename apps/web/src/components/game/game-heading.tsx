export const gamePosterClass =
  "w-[6.5rem] shrink-0 self-start overflow-hidden rounded-[calc(var(--r-card)-4px)] shadow-[0_10px_30px_rgb(0_0_0/0.45)] ring-1 ring-[rgb(255_255_255/0.08)] sm:w-32 min-[900px]:relative min-[900px]:-mt-32 min-[900px]:!w-full min-[900px]:[grid-area:poster]";

export const gameGridClass =
  "relative mx-auto max-w-3xl min-[900px]:grid min-[900px]:max-w-5xl min-[900px]:grid-cols-[16.5rem_minmax(0,1fr)] min-[900px]:grid-rows-[auto_auto_auto_auto_1fr] min-[900px]:gap-x-10 min-[900px]:px-4 min-[900px]:[grid-template-areas:'poster_title'_'poster_main'_'actions_main'_'summary_main'_'._main']";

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
    <header className="relative -mt-16 flex items-end gap-4 sm:-mt-20 min-[900px]:contents">
      {poster}
      <div className="min-w-0 flex-1 pb-0.5 min-[900px]:self-end min-[900px]:pb-0 min-[900px]:[grid-area:title]">
        <h1 className="font-display text-title2 text-label [overflow-wrap:anywhere] sm:text-title1 min-[900px]:text-large-title">{title}</h1>
        {badge}
        <p className="mt-1 flex min-h-5 flex-wrap items-center gap-x-2 text-subhead text-label-2">{meta}</p>
        {status}
      </div>
    </header>
  );
}
