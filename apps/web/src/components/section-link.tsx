"use client";

import type { AnchorHTMLAttributes } from "react";
import { prefersReducedMotion } from "@/lib/motion";

/**
 * Scrolls to the section `id` on this page: smoothly (a dissolve-free jump with Reduce Motion), every
 * time it is asked (also when the URL already has that hash), stopping below the sticky top bar (the
 * section's `scroll-margin-top`, e.g. `scroll-mt-24`). The hash is replaced, not pushed, so Back still
 * leaves the page. With `focus` (keyboard activation), focus moves to the section, so the next Tab and
 * screen readers continue from there.
 */
export function scrollToSection(id: string, { focus = false }: { focus?: boolean } = {}) {
  const target = document.getElementById(id);
  if (!target) return false;
  target.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
  if (window.location.hash !== `#${id}`)
    // Keep history.state: the router and the scroll restoration keep their data there.
    window.history.replaceState(window.history.state, "", `#${id}`);
  if (focus) {
    if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
  }
  return true;
}

/**
 * A link to a section of the same page (`section` is its id). Unlike a plain `#hash` link it scrolls
 * instead of teleporting and works again after the person scrolls away. Modified clicks (new tab) and
 * a missing section fall back to the browser.
 */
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
        // detail 0: Enter on the link (a pointer click counts its clicks).
        if (scrollToSection(section, { focus: event.detail === 0 })) event.preventDefault();
      }}
    />
  );
}
