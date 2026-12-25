import "server-only";
import type { Metadata } from "next";
import {
  shareClubText,
  shareGameText,
  shareInviteText,
  shareListText,
  sharePages,
  shareProfileText,
  linkPath,
  type LinkKind,
} from "@clube-do-jogo/domain";
import { opensDocument, resolveLink } from "@/lib/links";
import { getServerSiteUrl } from "@/lib/site-url";
import { neutralSharePage, shareMetadata, withinTime, type SharePage } from "./metadata";
import { shareImagePath, shareTarget, type ShareKind } from "./path";
import {
  NEUTRAL_IMAGE,
  readShareClub,
  readShareGame,
  readShareInvite,
  readShareList,
  readShareProfile,
  shareVersion,
  SITE_VERSION,
} from "./read";

const LIMIT_MS = 2500;
const SHARE_KIND: Record<LinkKind, ShareKind> = { jogo: "jogo", perfil: "perfil", lista: "lista" };

async function metadataOf(read: () => Promise<SharePage>): Promise<Metadata> {
  const page = await withinTime(read, LIMIT_MS);
  const site = page && siteUrl();
  return page && site ? shareMetadata(site, page) : {};
}

function siteUrl() {
  try {
    return getServerSiteUrl();
  } catch (error) {
    console.warn("Prévia de link sem endereço do site:", error);
    return null;
  }
}

const linkOnly = async (metadata: () => Promise<Metadata>): Promise<Metadata> => ((await opensDocument()) ? metadata() : {});

function entity<T>(kind: LinkKind, raw: string, read: (id: string) => Promise<T | null>, page: (found: T, path: string, id: string) => SharePage) {
  return metadataOf(async () => {
    const link = await resolveLink(kind, raw);
    const target = link && shareTarget(SHARE_KIND[kind], link.id);
    if (!link || !target) return neutralSharePage(linkPath(kind, { id: raw }), NEUTRAL_IMAGE);
    const found = await read(target.id);
    return found ? page(found, linkPath(kind, link), target.id) : neutralSharePage(linkPath(kind, link), NEUTRAL_IMAGE);
  });
}

export function sitePageMetadata(page: keyof typeof sharePages, path: string, tab?: string): Promise<Metadata> {
  const image = shareImagePath({ kind: "site", id: page === "buscar" ? "buscar" : "inicio" }, SITE_VERSION);
  return metadataOf(async () => ({ path, text: sharePages[page], image, tab }));
}

export const gameMetadata = (id: string) =>
  entity("jogo", id, readShareGame, (game, path, target) => ({
    path,
    text: shareGameText(game),
    image: shareImagePath({ kind: "jogo", id: target }, shareVersion(game)),
    tab: game.title,
  }));

export const listMetadata = (id: string) =>
  linkOnly(() =>
    entity("lista", id, readShareList, (list, path, target) => ({
      path,
      text: shareListText(list),
      image: shareImagePath({ kind: "lista", id: target }, shareVersion(list)),
      tab: list.title,
    })),
  );

export const profileMetadata = (id: string) =>
  linkOnly(() =>
    entity("perfil", id, readShareProfile, (profile, path, target) => ({
      path,
      text: shareProfileText({ name: profile.name, bio: profile.bio, favorites: profile.favorites.map(({ title }) => title) }),
      image: shareImagePath({ kind: "perfil", id: target }, shareVersion(profile)),
      tab: profile.name,
    })),
  );

export const clubMetadata = (slug: string) =>
  metadataOf(async () => {
    const target = shareTarget("clube", slug);
    if (!target) return neutralSharePage(`/c/${encodeURIComponent(slug)}`, NEUTRAL_IMAGE);
    const club = await readShareClub(target.id);
    if (!club) return neutralSharePage(`/c/${target.id}`, NEUTRAL_IMAGE);
    return {
      path: `/c/${target.id}`,
      text: shareClubText(club.name),
      image: shareImagePath(target, shareVersion(club)),
      tab: club.name,
    };
  });

export function inviteMetadata(token: string): Promise<Metadata> {
  const path = `/convite/${encodeURIComponent(token)}`;
  return linkOnly(() => metadataOf(async () => {
    const invite = await readShareInvite(token);
    const target = invite && shareTarget("clube", invite.club.slug);
    const club = target && (await readShareClub(target.id));
    if (!invite || !target || !club) return neutralSharePage(path, NEUTRAL_IMAGE);
    return {
      path,
      text: shareInviteText({ club: invite.club.name, inviter: invite.inviter?.name, members: invite.member_count }),
      image: shareImagePath(target, shareVersion(club)),
      tab: `Convite para ${invite.club.name}`,
    };
  }));
}
