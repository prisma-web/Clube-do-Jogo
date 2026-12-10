import type { Metadata, Viewport } from "next";
import { Fredoka, Geist, Geist_Mono, Gelasio, Nunito } from "next/font/google";
import localFont from "next/font/local";
import { AppFrame } from "@/components/app-frame";
import { PwaRegistration } from "@/components/pwa-registration";
import { KeyboardState } from "@/hooks/use-keyboard-inset";
import { ScrollRestoration } from "@/lib/scroll-restoration-client";
import { profileThemeScript } from "@/lib/profile-theme";
import { legacyThemeAliases, themes } from "@/lib/themes";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "fallback",
  preload: false,
});

const nunito = Nunito({
  variable: "--font-nunito",
  subsets: ["latin"],
  display: "fallback",
  preload: false,
});

const fredoka = Fredoka({
  variable: "--font-fredoka",
  subsets: ["latin"],
  weight: ["500", "600"],
  display: "fallback",
  preload: false,
});

const gelasio = Gelasio({
  variable: "--font-gelasio",
  subsets: ["latin"],
  display: "fallback",
  preload: false,
});

const domitian = localFont({
  variable: "--font-domitian",
  src: [
    { path: "../fonts/Domitian-400.woff2", weight: "400", style: "normal" },
    { path: "../fonts/Domitian-700.woff2", weight: "700", style: "normal" },
  ],
  display: "fallback",
  preload: false,
  adjustFontFallback: "Times New Roman",
});

const themeBootColors = Object.fromEntries(
  themes.map((theme) => [theme.id, theme.background]),
);

export const metadata: Metadata = {
  title: {
    default: "Clube do Jogo",
    template: "%s · Clube do Jogo",
  },
  description: "Vote, jogue e compartilhe cada mês com o Clube do Jogo.",
  applicationName: "Clube do Jogo",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Clube do Jogo",
  },
};

export const viewport: Viewport = {
  themeColor: "#0a0a0e",
  colorScheme: "dark light",
  interactiveWidget: "resizes-content",
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const localMvp =
    process.env.NODE_ENV === "development" &&
    process.env.LOCAL_CATALOG_MVP === "true";
  const forceDefaultTheme =
    process.env.NODE_ENV === "development" &&
    process.env.NEXT_PUBLIC_FORCE_DEFAULT_THEME === "true";
  return (
    <html
      lang="pt-BR"
      data-theme="original"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${nunito.variable} ${fredoka.variable} ${gelasio.variable} ${domitian.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-bg font-sans text-label">
        {!localMvp && (
          <script
            id="theme-init"
            suppressHydrationWarning
            dangerouslySetInnerHTML={{
              __html: `try{var t=${forceDefaultTheme ? "'original'" : "localStorage.getItem('clube-do-jogo:theme')"};var c=${JSON.stringify(themeBootColors)};var a=${JSON.stringify(legacyThemeAliases)};if(a[t])t=a[t];${forceDefaultTheme ? "" : profileThemeScript};if(c[t]){document.documentElement.dataset.theme=t;var m=document.querySelector('meta[name="theme-color"]');if(m)m.content=c[t]}if(localStorage.getItem('clube-do-jogo:reduce-motion')==='true')document.documentElement.dataset.reduceMotion='true'}catch(e){}`,
            }}
          />
        )}
        <ScrollRestoration />
        {localMvp ? (
          children
        ) : (
          <>
            <AppFrame>{children}</AppFrame>
            <PwaRegistration />
          </>
        )}
        <KeyboardState />
      </body>
    </html>
  );
}
