"use client";

import { Globe, LogOut, Settings, UserRound } from "lucide-react";
import { getRetrospectiveAvailability, retrospectiveHref } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { useAppPick } from "./app-provider";
import { useClub } from "./club-provider";
import { Avatar } from "./ui/avatar";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "./ui/menu";
import { cn } from "@/lib/utils";
import { releaseBrowserPush } from "@/lib/push-client";

export function AccountLink() {
  const { profile } = useAppPick("profile");
  return (
    <Link href="/conta" aria-label="Ajustes da conta" className="grid size-11 shrink-0 place-items-center rounded-full">
      <Avatar src={profile?.avatar_url} crop={profile?.avatar_crop} name={profile?.name} className="size-9" />
    </Link>
  );
}

export function UserMenu({ rail }: { rail?: boolean }) {
  const { profile, isAdmin, signOut } = useAppPick("profile", "isAdmin", "signOut");
  const { club } = useClub();
  const retrospective = getRetrospectiveAvailability();
  return (
    <Menu>
      <MenuTrigger asChild>
        <button
          aria-label="Abrir menu da conta"
          className={cn(
            "flex w-full min-w-0 items-center gap-3 rounded-[12px] p-2 text-left transition-colors hover:bg-fill-4",
            rail && "w-auto rounded-full p-1.5 rail-wide:w-full rail-wide:rounded-[14px] rail-wide:p-2",
          )}
        >
          <Avatar
            src={profile?.avatar_url}
            crop={profile?.avatar_crop}
            name={profile?.name}
            className="size-10 shrink-0"
          />
          <span className={cn("min-w-0", rail && "hidden rail-wide:block")}>
            <span className="block truncate text-subhead font-semibold text-label">
              {profile?.name || "Meu perfil"}
            </span>
            <span className="block text-caption text-label-2">{isAdmin ? "Administrador" : "Minha conta"}</span>
          </span>
        </button>
      </MenuTrigger>
      <MenuContent align="start" side="right" sideOffset={8}>
        <MenuItem href="/perfil" icon={<UserRound />}>
          Ver perfil
        </MenuItem>
        {retrospective.active && (
          <MenuItem href={retrospectiveHref(club?.slug, retrospective.year)} icon={<Globe />}>
            Retrospectiva
          </MenuItem>
        )}
        <MenuItem href="/conta" icon={<Settings />}>
          Ajustes
        </MenuItem>
        <MenuSeparator />
        <MenuItem
          destructive
          icon={<LogOut />}
          onSelect={() => void releaseBrowserPush().then(signOut)}
        >
          Sair da conta
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
