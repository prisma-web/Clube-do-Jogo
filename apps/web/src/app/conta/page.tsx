"use client";

import { useState } from "react";
import { productUpdateTitle } from "@clube-do-jogo/domain";
import { Bell, FileText, Gamepad2, HeartHandshake, Lock, LogOut, Megaphone, Palette, ScrollText, ShieldCheck, SlidersHorizontal } from "lucide-react";
import Link from "@/components/app-link";
import { useApp } from "@/components/app-provider";
import { PlatformsSheet } from "@/components/diary/platforms-sheet";
import { openProductUpdate } from "@/components/product-update-dialog";
import { Avatar } from "@/components/ui/avatar";
import { ListRow, ListSection } from "@/components/ui/list";
import { Page, PageHeader } from "@/components/ui/page";
import { releaseBrowserPush } from "@/lib/push-client";
import { getSelectableThemes } from "@/lib/themes";

export default function AccountSettings() {
  const { profile, theme, unlockedThemeIds, signOut, productUpdate } = useApp();
  const [consolesOpen, setConsolesOpen] = useState(false);
  const themeName = getSelectableThemes(unlockedThemeIds).find((option) => option.id === theme)?.name;
  return (
    <Page width="sm">
      <PageHeader back="/inicio" title="Ajustes" />

      <Link href="/perfil" className="card flex min-h-20 items-center gap-4 p-4 transition-colors duration-100 hover:bg-fill-4 active:bg-fill-3">
        <Avatar src={profile?.avatar_url} crop={profile?.avatar_crop} name={profile?.name} className="size-16 shrink-0 text-title3" />
        <span className="min-w-0">
          <span className="block truncate text-title3 text-label">{profile?.name || "Meu perfil"}</span>
          <span className="mt-0.5 block text-subhead text-accent-text">Ver meu perfil</span>
        </span>
      </Link>

      <ListSection>
        <ListRow leading={<Palette className="size-5" />} title="Aparência" trailing={themeName} href="/conta/aparencia" />
        <ListRow leading={<Bell className="size-5" />} title="Notificações" href="/conta/notificacoes" />
        <ListRow leading={<SlidersHorizontal className="size-5" />} title="Preferências" href="/conta/preferencias" />
        <ListRow leading={<Gamepad2 className="size-5" />} title="Meus consoles" chevron onClick={() => setConsolesOpen(true)} />
        <ListRow leading={<Lock className="size-5" />} title="Privacidade" href="/conta/privacidade" />
        <ListRow leading={<ShieldCheck className="size-5" />} title="Conta e segurança" href="/conta/seguranca" />
      </ListSection>

      <ListSection>
        {productUpdate ? (
          <ListRow
            leading={<Megaphone className="size-5" />}
            title={productUpdateTitle(productUpdate.pages[0])}
            chevron
            onClick={openProductUpdate}
          />
        ) : null}
        <ListRow leading={<HeartHandshake className="size-5" />} title="Regras da comunidade" href="/legal/comunidade" />
        <ListRow leading={<ScrollText className="size-5" />} title="Termos de uso" href="/legal/termos" />
        <ListRow leading={<FileText className="size-5" />} title="Política de privacidade" href="/legal/privacidade" />
      </ListSection>

      <ListSection>
        <ListRow
          leading={<LogOut className="size-5" />}
          title="Sair da conta"
          onClick={() => void releaseBrowserPush().then(signOut)}
        />
      </ListSection>

      <PlatformsSheet open={consolesOpen} onOpenChange={setConsolesOpen} />
    </Page>
  );
}
