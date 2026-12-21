"use client";

import { useGotyCard, useGotyEdition } from "@clube-do-jogo/client";
import {
  GOTY_2026_DEFAULT_EVENT,
  GOTY_2026_OFFICIAL_CATEGORIES,
  GOTY_PATH,
  gotyCardSummary,
  gotyCopy,
  gotyPhase,
  gotyTiming,
  type StaffPostCard,
} from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { useAppPick } from "@/components/app-provider";
import { GameCover } from "@/components/game-cover";
import { buttonClass } from "@/components/ui/button";
import { CoverRow } from "@/components/ui/cover-card";
import { cn } from "@/lib/utils";

const cardClass = "card group relative flex min-h-[7.5rem] overflow-hidden p-0 transition-colors duration-150 hover:bg-bg-3";
const linkClass = "text-headline text-label after:absolute after:inset-0 after:rounded-[inherit]";

function MemberGoty() {
  const event = useGotyEdition().data;
  const card = useGotyCard(event?.edition_year).data;
  if (!event) return null;
  const summary = gotyCardSummary(gotyPhase(event), card?.answered, GOTY_2026_OFFICIAL_CATEGORIES.length);
  return (
    <GotyCard
      title={event.title}
      line={summary.line}
      detail={gotyTiming(event)}
      action={summary.action}
      primary={summary.primary}
      covers={(card?.nominees ?? []).filter(({ image_url }) => image_url?.trim())}
    />
  );
}

function GotyCard({
  title,
  line,
  detail,
  action,
  primary,
  covers = [],
}: {
  title: string;
  line: string;
  detail?: string;
  action: string;
  primary: boolean;
  covers?: ReadonlyArray<{ id: string; title: string; image_url: string | null }>;
}) {
  return (
    <div className={cardClass}>
      {covers.length > 0 && <CoverRow covers={covers} className="w-80 shrink-0 self-stretch rounded-none" />}
      <div className="flex min-w-0 flex-1 items-center gap-4 px-5 py-4">
        <div className="min-w-0 flex-1">
          <Link href={GOTY_PATH} className={linkClass}>
            {title}
            <span className="sr-only">. {gotyCopy.cardOpenLabel}</span>
          </Link>
          <p className="tabular mt-0.5 line-clamp-2 text-subhead text-label-2">{line}</p>
          {detail && <p className="mt-0.5 truncate text-footnote text-label-2">{detail}</p>}
        </div>
        <span aria-hidden className={buttonClass({ size: "sm", variant: primary ? "filled" : "gray", className: "pointer-events-none" })}>
          {action}
        </span>
      </div>
    </div>
  );
}

function PostCard({ post }: { post: StaffPostCard }) {
  return (
    <div className={cardClass}>
      {post.cover_url && (
        <span className="relative w-52 shrink-0 self-stretch overflow-hidden bg-fill-3">
          <GameCover src={post.cover_url} alt="" className="absolute inset-0 size-full object-cover" />
        </span>
      )}
      <div className="min-w-0 flex-1 self-center px-5 py-4">
        <Link href={`/novidades/${post.id}`} className={linkClass}>
          <span className="line-clamp-2 [overflow-wrap:anywhere]">{post.title}</span>
        </Link>
        {post.summary && <p className="mt-0.5 line-clamp-2 text-subhead text-label-2">{post.summary}</p>}
      </div>
    </div>
  );
}

export function NewsRow({ posts }: { posts: readonly StaffPostCard[] }) {
  const { user } = useAppPick("user");
  const event = useGotyEdition().data;
  const later = Boolean(event) && gotyPhase(event!) !== "open";
  return (
    <section aria-label="Novidades" className="dh-cards [--card-min:27rem]">
      <div className={cn("grid empty:hidden", later && "order-last")}>
        {user ? (
          <MemberGoty />
        ) : (
          <GotyCard title={GOTY_2026_DEFAULT_EVENT.title} line={gotyCopy.cardInvite} action={gotyCopy.cardGuess} primary={false} />
        )}
      </div>
      {posts.map((post) => (
        <PostCard key={post.id} post={post} />
      ))}
    </section>
  );
}
