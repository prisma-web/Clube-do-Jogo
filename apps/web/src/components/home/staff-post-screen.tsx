"use client";

import { useStaffPost } from "@clube-do-jogo/client";
import { ArrowUpRight, Newspaper } from "lucide-react";
import { GameCover } from "@/components/game-cover";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Page, PageHeader } from "@/components/ui/page";
import { QueryState } from "@/components/ui/query-state";
import { Skeleton } from "@/components/ui/skeleton";

const dateFormat = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", year: "numeric" });

function PostSkeleton() {
  return (
    <div className="space-y-4" aria-label="Carregando">
      <Skeleton className="aspect-video w-full" />
      <Skeleton className="h-8 w-4/5" />
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}

export function StaffPostScreen({ id }: { id: string }) {
  const query = useStaffPost(id);
  const missing = <EmptyState icon={<Newspaper />} title="Esta novidade não está mais disponível" />;
  return (
    <Page>
      <PageHeader title="Novidade" back="/inicio" backLabel="Início" />
      <QueryState query={query} skeleton={<PostSkeleton />} empty={missing} isEmpty={(post) => !post}>
        {(post) =>
          post && (
            <article className="space-y-4">
              {post.cover_url && <GameCover src={post.cover_url} alt="" sizes="(min-width: 768px) 768px, 100vw" className="aspect-video w-full rounded-card object-cover" />}
              <header>
                <h2 className="font-display text-title1 text-label [overflow-wrap:anywhere]">{post.title}</h2>
                {post.published_at && (
                  <time dateTime={post.published_at} className="mt-1 block text-subhead text-label-2">
                    {dateFormat.format(new Date(post.published_at))}
                  </time>
                )}
              </header>
              {(post.body || post.summary) && (
                <p className="whitespace-pre-line text-body text-label [overflow-wrap:anywhere]">{post.body || post.summary}</p>
              )}
              {post.link && (
                <ButtonLink
                  href={post.link}
                  variant="tinted"
                  {...(!post.link.startsWith("/") && { target: "_blank", rel: "noopener noreferrer" })}
                >
                  {post.link.startsWith("/") ? "Abrir" : "Abrir link"}
                  {!post.link.startsWith("/") && <ArrowUpRight aria-hidden />}
                </ButtonLink>
              )}
            </article>
          )
        }
      </QueryState>
    </Page>
  );
}
