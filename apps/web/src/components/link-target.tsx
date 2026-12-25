"use client";

import { createContext, useContext, useEffect, type ReactNode } from "react";
import { CloudOff, Gamepad2, ListX, UserRound } from "lucide-react";
import { useParams } from "next/navigation";
import { useLinkTarget, type RouteLink } from "@clube-do-jogo/client";
import type { LinkResolution } from "@clube-do-jogo/data";
import { gamePageLabels, linkLabels, linkPath, linkSuffix, listLabels, profileLabels, type LinkKind, type LinkTarget } from "@clube-do-jogo/domain";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

interface Seed {
  kind: LinkKind;
  segment: string;
  target: LinkResolution;
}

const SeedContext = createContext<Seed | null>(null);

export function LinkSeed({ kind, segment, target, children }: { kind: LinkKind; segment: string; target: LinkResolution | null; children: ReactNode }) {
  return <SeedContext value={target ? { kind, segment, target } : null}>{children}</SeedContext>;
}

export function linkUrl(kind: LinkKind, target: LinkTarget) {
  return `${window.location.origin}${linkPath(kind, target)}`;
}

export function useRouteLink(kind: LinkKind): RouteLink {
  const { id: raw = "" } = useParams<{ id: string }>();
  const seed = useContext(SeedContext);
  const link = useLinkTarget(kind, raw, seed?.kind === kind && seed.segment === raw ? seed.target : null);
  const { id, slug } = link.target ?? {};
  useEffect(() => {
    if (!id || !slug || slug === raw) return;
    const suffix = linkSuffix(kind, window.location.pathname);
    if (suffix === null) return;
    window.history.replaceState(window.history.state, "", `${linkPath(kind, { id, slug }, suffix)}${window.location.search}${window.location.hash}`);
  }, [id, kind, raw, slug]);
  return link;
}

const MISSING = {
  jogo: { icon: <Gamepad2 />, title: gamePageLabels.notFound, message: undefined },
  perfil: { icon: <UserRound />, title: profileLabels.notFoundTitle, message: profileLabels.notFoundMessage },
  lista: { icon: <ListX />, title: listLabels.notFound, message: listLabels.notFoundMessage },
} as const;

export function RouteLinkMissing({ kind }: { kind: LinkKind }) {
  const { icon, title, message } = MISSING[kind];
  return <EmptyState icon={icon} title={title} message={message} />;
}

export function RouteLinkFailed({ link }: { link: RouteLink }) {
  return (
    <EmptyState
      icon={<CloudOff />}
      title={linkLabels.failedTitle}
      message={link.offline ? linkLabels.offline : link.error?.message}
      action={
        <Button variant="tinted" onClick={link.retry}>
          {linkLabels.retry}
        </Button>
      }
    />
  );
}

export function WithRouteLink({ kind, children, fallback = null }: { kind: LinkKind; children: (id: string) => ReactNode; fallback?: ReactNode }) {
  const link = useRouteLink(kind);
  if (link.missing) return <RouteLinkMissing kind={kind} />;
  if (link.error || link.offline) return <RouteLinkFailed link={link} />;
  return link.id ? children(link.id) : fallback;
}
