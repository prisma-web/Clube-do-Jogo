"use client";
import { useEffect, useRef, useState } from "react";
type Turnstile = {
  render: (container: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}
export function Captcha({
  onToken,
  resetKey = 0,
}: {
  onToken: (token: string) => void;
  resetKey?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState(false);
  const callback = useRef(onToken);
  useEffect(() => {
    callback.current = onToken;
  }, [onToken]);
  const key = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  useEffect(() => {
    if (!key) return;
    let widget: string | undefined;
    let alive = true;
    const render = () => {
      if (!alive || !ref.current || !window.turnstile) return;
      widget = window.turnstile.render(ref.current, {
        sitekey: key,
        theme: "auto",
        callback: (token: string) => callback.current(token),
        "expired-callback": () => callback.current(""),
        "error-callback": () => {
          callback.current("");
          setError(true);
        },
      });
    };
    let script = document.querySelector<HTMLScriptElement>(
      "script[data-turnstile]",
    );
    if (window.turnstile) render();
    else {
      if (!script) {
        script = document.createElement("script");
        script.src =
          "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = true;
        script.dataset.turnstile = "true";
        document.head.appendChild(script);
      }
      script.addEventListener("load", render);
    }
    return () => {
      alive = false;
      script?.removeEventListener("load", render);
      if (widget) window.turnstile?.remove(widget);
    };
  }, [key, resetKey]);
  return key ? (
    <div>
      <div ref={ref} />
      {error && (
        <p role="alert" className="tone-negative tone-text text-subhead">
          A verificação não carregou. Recarregue a página para tentar novamente.
        </p>
      )}
    </div>
  ) : null;
}
