export const LANDING_HEADLINE = ["Joguem separados.", "Discutam juntos."] as const;

export const LANDING_INK = "#f4f2fb";

export function isLandingPath(pathname: string): boolean {
  return pathname === "/" || pathname === "/sobre";
}

export const ANDROID_APK_PATH = "/baixar/android";

const TESTFLIGHT = /^https:\/\/testflight\.apple\.com\/join\/[A-Za-z0-9]+$/;

export function testflightUrl(raw: string | undefined): string | null {
  const value = raw?.trim();
  return value && TESTFLIGHT.test(value) ? value : null;
}

export interface AppChannels {
  line: string;
  appAnswer: string;
}

export function appChannels(iphone: boolean): AppChannels {
  return iphone
    ? {
        line: "Android, iPhone e navegador",
        appAnswer: "Não. Tudo funciona no navegador. O app para Android e iPhone é opcional e usa a mesma conta.",
      }
    : {
        line: "Android e navegador",
        appAnswer: "Não. Tudo funciona no navegador. O app para Android é opcional e usa a mesma conta; o de iPhone chega em breve.",
      };
}

export function nextTalk(current: number, count: number, random: () => number = Math.random): number {
  if (count < 2) return 0;
  const pick = Math.min(count - 2, Math.floor(random() * (count - 1)));
  return pick >= current ? pick + 1 : pick;
}

export const APP_BANNER_DISMISSED_KEY = "clube-do-jogo:app-banner-fechado";

export function showsAppBanner(userAgent: string, dismissed: string | null): boolean {
  return /Android/i.test(userAgent) && dismissed !== "1";
}

export const appBannerScript = `try{if((${showsAppBanner})(navigator.userAgent,localStorage.getItem(${JSON.stringify(APP_BANNER_DISMISSED_KEY)})))document.documentElement.dataset.appBanner="android"}catch(e){}`;
