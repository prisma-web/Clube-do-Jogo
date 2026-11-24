"use client";

import type { ComponentProps, MouseEvent, ReactNode } from "react";
import Link from "@/components/app-link";
import { useApp } from "@/components/app-provider";
import { Avatar } from "@/components/ui/avatar";
import type { AvatarCrop } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Whatever names a person on screen: an id plus, when known, the name and the avatar. */
export interface PersonRef {
  id: string;
  name?: string | null;
  avatar_url?: string | null;
  avatar_crop?: AvatarCrop | null;
}

/** A person's profile. Your own opens `/perfil` (your profile, with what only you see). */
export function profilePath(userId: string, myId?: string | null) {
  return userId === myId ? "/perfil" : `/perfil/${encodeURIComponent(userId)}`;
}

/** The accessible name of a link to a profile: "Perfil de Ana Ribeiro". */
export function profileLabel(name?: string | null) {
  return `Perfil de ${name?.trim() || "membro"}`;
}

/**
 * The person's address for the signed-in reader. Links stop the click from reaching a clickable
 * parent (a chat bubble opens its actions on tap, a row opens a sheet), so the name or face always
 * goes to the profile; pointer events still bubble, so holds and swipes on the row keep working.
 */
function useProfileHref(userId: string) {
  const { user } = useApp();
  return profilePath(userId, user?.id);
}

function stop(event: MouseEvent) {
  event.stopPropagation();
}

type LinkProps = Omit<ComponentProps<typeof Link>, "href" | "children">;

/**
 * A person's name as a link to their profile. Renders `children` when given (e.g. "Você"), otherwise
 * the name. Styled as text: pass classes for weight and color; the underline shows on hover.
 */
export function PersonLink({
  person,
  children,
  className,
  onClick,
  ...props
}: LinkProps & { person: PersonRef; children?: ReactNode }) {
  const href = useProfileHref(person.id);
  return (
    <Link
      href={href}
      aria-label={children ? undefined : profileLabel(person.name)}
      title={person.name || undefined}
      onClick={(event) => {
        stop(event);
        onClick?.(event);
      }}
      className={cn("rounded-[4px] decoration-[0.08em] underline-offset-2 hover:underline", className)}
      {...props}
    >
      {children ?? (person.name?.trim() || "Membro")}
    </Link>
  );
}

/**
 * A person's avatar as a link to their profile. Beside a `PersonLink` with the same destination, pass
 * `decorative` so screen readers and the tab order meet the profile once (the name carries it).
 */
export function PersonAvatar({
  person,
  className,
  avatarClassName,
  decorative = false,
}: {
  person: PersonRef;
  /** Classes of the link (layout: margins, self-alignment). */
  className?: string;
  /** Classes of the circle (size, text size). */
  avatarClassName?: string;
  decorative?: boolean;
}) {
  const href = useProfileHref(person.id);
  return (
    <Link
      href={href}
      onClick={stop}
      aria-label={decorative ? undefined : profileLabel(person.name)}
      aria-hidden={decorative || undefined}
      tabIndex={decorative ? -1 : undefined}
      className={cn("inline-flex shrink-0 rounded-full transition-opacity hover:opacity-85", className)}
    >
      <Avatar src={person.avatar_url} crop={person.avatar_crop} name={person.name} className={avatarClassName} />
    </Link>
  );
}

/** Href-only form, for rows that are themselves a link to the person (`ListRow href`, cards). */
export function useProfileLink(userId: string) {
  return useProfileHref(userId);
}
