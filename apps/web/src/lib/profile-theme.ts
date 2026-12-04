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
