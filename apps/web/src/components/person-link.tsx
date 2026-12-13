"use client";

import type { ComponentProps, MouseEvent, ReactNode } from "react";
import { personPreview, usePrefetchPerson } from "@clube-do-jogo/client";
import Link from "@/components/app-link";
import { useAppPick } from "@/components/app-provider";
import { Avatar } from "@/components/ui/avatar";
import type { AvatarCrop } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface PersonRef {
  id: string;
  name?: string | null;
  avatar_url?: string | null;
  avatar_crop?: AvatarCrop | null;
}

export function profilePath(userId: string, myId?: string | null) {
  return userId === myId ? "/perfil" : `/perfil/${encodeURIComponent(userId)}`;
}

export function profileLabel(name?: string | null) {
  return `Perfil de ${name?.trim() || "membro"}`;
}

function useProfileHref(userId: string) {
  const { user } = useAppPick("user");
  return profilePath(userId, user?.id);
}

export function usePersonWarmup() {
  const prefetch = usePrefetchPerson();
  return (person: PersonRef) => {
    const known = personPreview(person.id);
    prefetch({
      id: person.id,
      name: person.name ?? known?.name ?? null,
      avatar_url: person.avatar_url === undefined ? (known?.avatar_url ?? null) : person.avatar_url,
      avatar_crop: person.avatar_crop === undefined ? (known?.avatar_crop ?? null) : person.avatar_crop,
    });
  };
}

function stop(event: MouseEvent) {
  event.stopPropagation();
}

type LinkProps = Omit<ComponentProps<typeof Link>, "href" | "children">;

export function PersonLink({
  person,
  children,
  className,
  onClick,
  onPointerDown,
  ...props
}: LinkProps & { person: PersonRef; children?: ReactNode }) {
  const href = useProfileHref(person.id);
  const warm = usePersonWarmup();
  return (
    <Link
      href={href}
      aria-label={children ? undefined : profileLabel(person.name)}
      title={person.name || undefined}
      onPointerDown={(event) => {
        warm(person);
        onPointerDown?.(event);
      }}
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

export function PersonAvatar({
  person,
  className,
  avatarClassName,
  decorative = false,
}: {
  person: PersonRef;
  className?: string;
  avatarClassName?: string;
  decorative?: boolean;
}) {
  const href = useProfileHref(person.id);
  const warm = usePersonWarmup();
  return (
    <Link
      href={href}
      onPointerDown={() => warm(person)}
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

export function useProfileLink(userId: string) {
  return useProfileHref(userId);
}
