import type { ReactNode } from "react";

export const profileAvatarClass = "size-[5.5rem] text-title2 ring-4 ring-[var(--bg)] sm:size-28 min-[900px]:size-44! min-[900px]:ring-[7px] min-[900px]:text-[3rem]";

export function ProfileIdentity({ avatar, name, bio }: { avatar: ReactNode; name: string; bio?: ReactNode }) {
  return (
    <header className="flex flex-col items-center text-center">
      {avatar}
      <h1 className="font-display mt-2 max-w-full text-title2 text-label [overflow-wrap:anywhere] sm:text-large-title min-[900px]:mt-4 min-[900px]:text-[2.75rem]! min-[900px]:leading-[1.08]">{name}</h1>
      {bio}
    </header>
  );
}
