export const MEMBER_HINT_COOKIE = "clube-membro";
export const MEMBER_HINT_MAX_AGE = 60 * 60 * 24 * 90;
export const MEMBER_HOME = "/inicio";

export function memberHintCookie(signedIn: boolean): string {
  return signedIn
    ? `${MEMBER_HINT_COOKIE}=1; path=/; max-age=${MEMBER_HINT_MAX_AGE}; samesite=lax`
    : `${MEMBER_HINT_COOKIE}=; path=/; max-age=0; samesite=lax`;
}

export function hasMemberHint(value: string | undefined): boolean {
  return value === "1";
}

export function rememberMember(signedIn: boolean) {
  if (signedIn || (document.cookie ?? "").split("; ").includes(`${MEMBER_HINT_COOKIE}=1`)) document.cookie = memberHintCookie(signedIn);
}

export function landingRedirect(pathname: string, member: boolean): string | null {
  return pathname === "/" && member ? MEMBER_HOME : null;
}
