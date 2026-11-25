"use client";

import type { AnchorHTMLAttributes } from "react";
import { prefersReducedMotion } from "@/lib/motion";

export function scrollToSection(id: string, { focus = false }: { focus?: boolean } = {}) {
  const target = document.getElementById(id);
  if (!target) return false;
  target.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
  if (window.location.hash !== `#${id}`)
    window.history.replaceState(window.history.state, "", `#${id}`);
  if (focus) {
    if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
  }
  return true;
}

export function SectionLink({
  section,
  onClick,
  ...props
}: Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & { section: string }) {
  return (
    <a
      {...props}
      href={`#${section}`}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
          return;
        if (scrollToSection(section, { focus: event.detail === 0 })) event.preventDefault();
      }}
    />
  );
}
