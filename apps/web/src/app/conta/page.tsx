"use client";

import { useState } from "react";
import { accountLabels, productUpdateTitle, SUPPORT_PATH } from "@clube-do-jogo/domain";
import { Bell, FileText, Gamepad2, HeartHandshake, LifeBuoy, Lock, LogOut, Megaphone, Palette, ScrollText, ShieldCheck, SlidersHorizontal } from "lucide-react";
import Link from "@/components/app-link";
import { useAppPick } from "@/components/app-provider";
import { PlatformsSheet } from "@/components/diary/platforms-sheet";
import { openProductUpdate } from "@/components/product-update-dialog";
import { Avatar } from "@/components/ui/avatar";
import { ListRow, ListSection } from "@/components/ui/list";
import { Page, PageHeader } from "@/components/ui/page";
import { releaseBrowserPush } from "@/lib/push-client";
import { getSelectableThemes } from "@/lib/themes";

export default function AccountSettings() {
  const { profile, theme, unlockedThemeIds, signOut, productUpdate } = useAppPick("profile", "theme", "unlockedThemeIds", "signOut", "productUpdate");
  const [consolesOpen, setConsolesOpen] = useState(false);
  const themeName = getSelectableThemes(unlockedThemeIds).find((option) => option.id === theme)?.name;
  return (
    <Page width="sm">
      <PageHeader back="/inicio" title={accountLabels.title} />

      <Link href="/perfil" className="card flex min-h-20 items-center gap-4 p-4 transition-colors duration-100 hover:bg-fill-4 active:bg-fill-3">
        <Avatar src={profile?.avatar_url} crop={profile?.avatar_crop} name={profile?.name} width={64} className="size-16 shrink-0 text-title3" />
        <span className="min-w-0">
          <span className="block truncate text-title3 text-label">{profile?.name || accountLabels.profileFallback}</span>
          <span className="mt-0.5 block text-subhead text-accent-text">{accountLabels.viewProfile}</span>
        </span>
      </Link>

      <ListSection>
        <ListRow leading={<Palette className="size-5" />} title={accountLabels.appearance} trailing={themeName} href="/conta/aparencia" />
        <ListRow leading={<Bell className="size-5" />} title={accountLabels.notifications} href="/conta/notificacoes" />
        <ListRow leading={<SlidersHorizontal className="size-5" />} title={accountLabels.preferences} href="/conta/preferencias" />
        <ListRow leading={<Gamepad2 className="size-5" />} title={accountLabels.consoles} chevron onClick={() => setConsolesOpen(true)} />
        <ListRow leading={<Lock className="size-5" />} title={accountLabels.privacy} href="/conta/privacidade" />
        <ListRow leading={<ShieldCheck className="size-5" />} title={accountLabels.security} href="/conta/seguranca" />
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
        <ListRow leading={<LifeBuoy className="size-5" />} title={accountLabels.support} href={SUPPORT_PATH} />
        <ListRow leading={<HeartHandshake className="size-5" />} title={accountLabels.community} href="/legal/comunidade" />
        <ListRow leading={<ScrollText className="size-5" />} title={accountLabels.terms} href="/legal/termos" />
        <ListRow leading={<FileText className="size-5" />} title={accountLabels.privacyPolicy} href="/legal/privacidade" />
      </ListSection>

      <ListSection>
        <ListRow
          leading={<LogOut className="size-5" />}
          title={accountLabels.signOut}
          onClick={() => void releaseBrowserPush().then(signOut)}
        />
      </ListSection>

      <PlatformsSheet open={consolesOpen} onOpenChange={setConsolesOpen} />
    </Page>
  );
}
