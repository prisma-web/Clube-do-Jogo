"use client";

import { useEffect } from "react";
import { X } from "lucide-react";
import { APP_BANNER_DISMISSED_KEY, showsAppBanner } from "@/lib/landing";

function readDismissed() {
  try {
    return window.localStorage.getItem(APP_BANNER_DISMISSED_KEY);
  } catch {
    return null;
  }
}

export function AppBannerClose() {
  useEffect(() => {
    if (showsAppBanner(navigator.userAgent, readDismissed())) document.documentElement.dataset.appBanner = "android";
  }, []);

  return (
    <button
      type="button"
      aria-label="Fechar aviso do app"
      className="lp-banner-close"
      onClick={() => {
        delete document.documentElement.dataset.appBanner;
        try {
          window.localStorage.setItem(APP_BANNER_DISMISSED_KEY, "1");
        } catch {}
      }}
    >
      <X aria-hidden className="size-5" />
    </button>
  );
}
