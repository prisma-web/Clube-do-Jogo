import type { ReactNode } from "react";

export const profileAvatarClass = "size-[5.5rem] text-title2 ring-4 ring-[var(--bg)] sm:size-28";

export function ProfileIdentity({ avatar, name, bio }: { avatar: ReactNode; name: string; bio?: ReactNode }) {
  return (
    <header className="flex flex-col items-center text-center">
      {avatar}
      <h1 className="font-display mt-2 max-w-full text-title2 text-label [overflow-wrap:anywhere] sm:text-large-title">{name}</h1>
      {bio}
    </header>
  );
}
