import type { ThemeId } from "./themes";

export const PROFILE_THEME_COOKIE = "clube-tema-do-perfil";
export const OWN_PROFILE = "eu";

declare global {
  interface Window {
    __profileTheme?: { profile: string; theme: ThemeId };
  }
}

export function profileInPath(pathname: string): string | null {
  const [, section, id] = pathname.split("/");
  return section === "perfil" ? id || OWN_PROFILE : null;
}

export const profileThemeScript = `var p=location.pathname.split('/'),k=document.cookie.match(/(?:^|; )${PROFILE_THEME_COOKIE}=([^.;]+)\\.([a-z0-9-]+)/);if(p[1]==='perfil'&&k&&k[1]===(p[2]||'${OWN_PROFILE}')&&c[k[2]]){t=k[2];window.__profileTheme={profile:k[1],theme:t}}`;

export function bootProfileTheme(profile: string | null): ThemeId | null {
  const boot = window.__profileTheme;
  return boot && boot.profile === profile ? boot.theme : null;
}

export const PROFILE_THEME_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

export function profileThemeCookie(profile: string, theme: ThemeId | null): string {
  return theme
    ? `${PROFILE_THEME_COOKIE}=${profile}.${theme}; path=/perfil; max-age=${PROFILE_THEME_COOKIE_MAX_AGE}; samesite=lax`
    : `${PROFILE_THEME_COOKIE}=; path=/perfil; max-age=0; samesite=lax`;
}
