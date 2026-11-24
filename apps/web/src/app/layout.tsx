import type { Metadata, Viewport } from "next";
import { Fredoka, Geist, Geist_Mono, Nunito } from "next/font/google";
import { AppFrame } from "@/components/app-frame";
import { PwaRegistration } from "@/components/pwa-registration";
import { KeyboardState } from "@/hooks/use-keyboard-inset";
import { ScrollRestoration } from "@/lib/scroll-restoration-client";
import { themes } from "@/lib/themes";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

// next/font gera um fallback local com `size-adjust` para cada fonte, então a troca da fonte
// de sistema para a web font não desloca o layout (docs/design-system.md › Anti-piscada).
// Geist Mono, Nunito and Fredoka are used only by optional themes (retro-tech, peaceful-island,
// cosmic-campfire): they still load when such a theme is active, but are not preloaded with
// high priority on every page.
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  preload: false,
});

const nunito = Nunito({
  variable: "--font-nunito",
  subsets: ["latin"],
  preload: false,
});

// Ilha Pacífica's display face (titles, tags, tab labels).
const fredoka = Fredoka({
  variable: "--font-fredoka",
  subsets: ["latin"],
  weight: ["500", "600"],
  preload: false,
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
  icons: {
    icon: [{ url: "/icon.png", type: "image/png", sizes: "512x512" }],
    apple: [{ url: "/icon.png", type: "image/png", sizes: "512x512" }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Clube do Jogo",
  },
};

export const viewport: Viewport = {
  themeColor: "#0a0a0e",
  colorScheme: "dark light",
  // Android: the on-screen keyboard shrinks the page (not only the visual viewport), so fixed layers, sheets and
  // composers end right above it, as in a native app. iOS ignores it (hooks/use-keyboard-inset.ts covers it).
  interactiveWidget: "resizes-content",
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
      className={`${geistSans.variable} ${geistMono.variable} ${nunito.variable} ${fredoka.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-bg font-sans text-label">
        {!localMvp && (
          <script
            id="theme-init"
            suppressHydrationWarning
            dangerouslySetInnerHTML={{
              __html: `try{var t=${forceDefaultTheme ? "'original'" : "localStorage.getItem('clube-do-jogo:theme')"};var c=${JSON.stringify(themeBootColors)};if(c[t]){document.documentElement.dataset.theme=t;var m=document.querySelector('meta[name="theme-color"]');if(m)m.content=c[t]}if(localStorage.getItem('clube-do-jogo:reduce-motion')==='true')document.documentElement.dataset.reduceMotion='true'}catch(e){}`,
            }}
          />
        )}
        {localMvp ? (
          children
        ) : (
          <>
            <AppFrame>{children}</AppFrame>
            <PwaRegistration />
          </>
        )}
        <ScrollRestoration />
        <KeyboardState />
      </body>
    </html>
  );
}
