import { clubHomeHref, clubTabHref, isClubHome, isClubTab } from "@clube-do-jogo/domain";

export {
  clubHomeHref,
  clubTabHref,
  gameHref,
  isClubHome,
  isClubTab,
  isMainScreen,
  libraryHref,
  libraryHrefForDiary,
  libraryHrefForPath,
  libraryTabOf,
  sectionOf,
  showsPhoneTabBar,
  type AppSection as Section,
} from "@clube-do-jogo/domain";

export function clubHref(slug: string, pathname: string) {
  const sub = pathname.match(/^\/c\/[^/]+\/([^/]+)/)?.[1];
  if (sub && ["jogos", "encontros", "conversa"].includes(sub)) return `/c/${slug}/${sub}`;
  const tab = isClubHome(pathname) ? new URLSearchParams(window.location.search).get("aba") : null;
  return isClubTab(tab) ? clubTabHref(slug, tab) : clubHomeHref(slug);
}
