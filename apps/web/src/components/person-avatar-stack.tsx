"use client";

import type { CSSProperties } from "react";
import { PersonAvatar, type PersonRef } from "@/components/person-link";
import { cn } from "@/lib/utils";

/**
 * `AvatarStack` whose faces each lead to the person's profile (voters, attendees). Same look: up to `max`
 * overlapping circles with a ring in the surface color, then a "+N". Use it only where the stack is not
 * inside another link or button; a stack that is part of a bigger link stays a plain `AvatarStack`.
 */
export function PersonAvatarStack({
  people,
  max = 4,
  size = "size-7",
  ring = "var(--bg-2)",
  className,
}: {
  people: ReadonlyArray<PersonRef>;
  max?: number;
  /** Tailwind size class of each circle (e.g. `size-7`). */
  size?: string;
  /** The color of the surface the stack sits on. */
  ring?: string;
  className?: string;
}) {
  const shown = people.slice(0, max);
  const rest = people.length - shown.length;
  const circle = cn(size, "ring-2 ring-[var(--avatar-ring)] text-[10px]");
  return (
    <span style={{ "--avatar-ring": ring } as CSSProperties} className={cn("flex items-center -space-x-2", className)}>
      {shown.map((person) => (
        <PersonAvatar key={person.id} person={person} avatarClassName={circle} />
      ))}
      {rest > 0 && (
        <span
          className={cn(
            "tabular inline-flex shrink-0 items-center justify-center rounded-full bg-[var(--avatar-fill,color-mix(in_srgb,var(--label)_13%,var(--bg-2)))] font-semibold text-label-2",
            circle,
          )}
        >
          +{rest}
        </span>
      )}
    </span>
  );
}
