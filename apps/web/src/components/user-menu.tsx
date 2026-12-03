"use client";

import { Globe, LogOut, Settings, UserRound } from "lucide-react";
import { getRetrospectiveAvailability } from "@clube-do-jogo/domain";
import { useApp } from "./app-provider";
import { useClub } from "./club-provider";
import { retrospectiveHref } from "./retrospective/retrospective-banner";
import { Avatar } from "./ui/avatar";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "./ui/menu";
import { releaseBrowserPush } from "@/lib/push-client";

export function UserMenu({ desktop = false }: { desktop?: boolean }) {
  const { profile, isAdmin, signOut } = useApp();
  const { club } = useClub();
  const retrospective = getRetrospectiveAvailability();
  return (
    <Menu>
      <MenuTrigger asChild>
        {desktop ? (
          <button
            aria-label="Abrir menu da conta"
            className="flex w-full min-w-0 items-center gap-3 rounded-[12px] p-2 text-left transition-colors hover:bg-fill-4"
          >
            <Avatar
              src={profile?.avatar_url}
              crop={profile?.avatar_crop}
              name={profile?.name}
              className="size-10 shrink-0"
            />
            <span className="min-w-0">
              <span className="block truncate text-subhead font-semibold text-label">
                {profile?.name || "Meu perfil"}
              </span>
              <span className="block text-caption text-label-2">{isAdmin ? "Administrador" : "Minha conta"}</span>
            </span>
          </button>
        ) : (
          <button aria-label="Abrir menu da conta" className="hit rounded-full">
            <Avatar
              src={profile?.avatar_url}
              crop={profile?.avatar_crop}
              name={profile?.name}
              className="size-9"
            />
          </button>
        )}
      </MenuTrigger>
      <MenuContent align={desktop ? "start" : "end"} side={desktop ? "right" : "bottom"} sideOffset={8}>
        <MenuItem href="/perfil" icon={<UserRound />}>
          Ver perfil
        </MenuItem>
        {retrospective.active && (
          <MenuItem href={retrospectiveHref(club?.slug, retrospective.year)} icon={<Globe />}>
            Retrospectiva
          </MenuItem>
        )}
        <MenuItem href="/conta" icon={<Settings />}>
          Configurações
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
