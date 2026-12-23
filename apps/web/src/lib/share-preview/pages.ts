import "server-only";
import type { Metadata } from "next";
import { headers } from "next/headers";
import {
  shareClubText,
  shareGameText,
  shareInviteText,
  shareListText,
  sharePages,
  shareProfileText,
} from "@clube-do-jogo/domain";
import { getServerSiteUrl } from "@/lib/site-url";
import { neutralSharePage, shareMetadata, withinTime, type SharePage } from "./metadata";
import { shareImagePath, shareTarget, type ShareKind } from "./path";
import {
  LANDING_VERSION,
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

async function opensDocument() {
  const destination = (await headers()).get("sec-fetch-dest");
  return destination === null || destination === "document";
}

const linkOnly = async (metadata: () => Promise<Metadata>): Promise<Metadata> => ((await opensDocument()) ? metadata() : {});

function entity<T>(kind: ShareKind, raw: string, path: (id: string) => string, read: (id: string) => Promise<T | null>, page: (found: T, path: string, id: string) => SharePage) {
  const target = shareTarget(kind, raw);
  if (!target) return metadataOf(async () => neutralSharePage(path(encodeURIComponent(raw)), NEUTRAL_IMAGE));
  return metadataOf(async () => {
    const found = await read(target.id);
    return found ? page(found, path(target.id), target.id) : neutralSharePage(path(target.id), NEUTRAL_IMAGE);
  });
}

export function sitePageMetadata(page: keyof typeof sharePages, path: string, tab?: string): Promise<Metadata> {
  const image = shareImagePath({ kind: "site", id: page }, page === "landing" ? LANDING_VERSION : SITE_VERSION);
  return metadataOf(async () => ({ path, text: sharePages[page], image, tab }));
}

export const gameMetadata = (id: string) =>
  entity("jogo", id, (game) => `/jogos/${game}`, readShareGame, (game, path, target) => ({
    path,
    text: shareGameText(game),
    image: shareImagePath({ kind: "jogo", id: target }, shareVersion(game)),
    tab: game.title,
  }));

export const listMetadata = (id: string) =>
  linkOnly(() =>
    entity("lista", id, (list) => `/listas/${list}`, readShareList, (list, path, target) => ({
      path,
      text: shareListText(list),
      image: shareImagePath({ kind: "lista", id: target }, shareVersion(list)),
      tab: list.title,
    })),
  );

export const profileMetadata = (id: string) =>
  linkOnly(() =>
    entity("perfil", id, (profile) => `/perfil/${profile}`, readShareProfile, (profile, path, target) => ({
      path,
      text: shareProfileText({ name: profile.name, bio: profile.bio, favorites: profile.favorites.map(({ title }) => title) }),
      image: shareImagePath({ kind: "perfil", id: target }, shareVersion(profile)),
      tab: profile.name,
    })),
  );

export const clubMetadata = (slug: string) =>
  entity("clube", slug, (club) => `/c/${club}`, readShareClub, (club, path, target) => ({
    path,
    text: shareClubText(club.name),
    image: shareImagePath({ kind: "clube", id: target }, shareVersion(club)),
    tab: club.name,
  }));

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
