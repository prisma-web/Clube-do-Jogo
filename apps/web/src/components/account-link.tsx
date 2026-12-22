"use client";

import Link from "@/components/app-link";
import { useAppPick } from "./app-provider";
import { Avatar } from "./ui/avatar";

export function AccountLink() {
  const { profile } = useAppPick("profile");
  return (
    <Link href="/conta" aria-label="Ajustes da conta" className="grid size-11 shrink-0 place-items-center rounded-full">
      <Avatar src={profile?.avatar_url} crop={profile?.avatar_crop} name={profile?.name} className="size-9" />
    </Link>
  );
}
