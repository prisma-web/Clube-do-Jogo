import { SESSION_TTL_MS } from "@clube-do-jogo/domain";

export const MEMBER_HINT_COOKIE = "clube-membro";
export const MEMBER_HOME = "/inicio";

function hintCookie(signedIn: boolean, secure: boolean): string {
  const value = signedIn ? "1" : "";
  const maxAge = signedIn ? SESSION_TTL_MS / 1000 : 0;
  return `${MEMBER_HINT_COOKIE}=${value}; path=/; max-age=${maxAge}; samesite=lax${secure ? "; secure" : ""}`;
}

export function hasMemberHint(value: string | undefined): boolean {
  return value === "1";
}

export function isRememberedMember(): boolean {
  return (document.cookie ?? "").split("; ").includes(`${MEMBER_HINT_COOKIE}=1`);
}

export function rememberMember(signedIn: boolean) {
  if (signedIn || isRememberedMember()) document.cookie = hintCookie(signedIn, globalThis.location?.protocol === "https:");
}

export function landingRedirect(pathname: string, member: boolean): string | null {
  return pathname === "/" && member ? MEMBER_HOME : null;
}

export const memberBootScript = `if(document.cookie.split("; ").includes("${MEMBER_HINT_COOKIE}=1"))document.documentElement.dataset.bootMember="1"`;
