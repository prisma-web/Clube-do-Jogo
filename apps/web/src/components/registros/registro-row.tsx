"use client";

import type { FollowedRegistro } from "@clube-do-jogo/data";
import { GAME_STATUS_LABELS, registroDateLabel, todayISO, type GameLog } from "@clube-do-jogo/domain";
import { useProfileLink } from "@/components/person-link";
import { Stars } from "@/components/diary/stars";
import { Avatar } from "@/components/ui/avatar";
import { ListRow } from "@/components/ui/list";

export function RegistroRow({ registro, onOpen }: { registro: GameLog; onOpen: () => void }) {
  const details = [registro.status_after && GAME_STATUS_LABELS[registro.status_after], registro.platform].filter(Boolean).join(" · ");
  return (
    <ListRow
      onClick={onOpen}
      chevron
      title={registroDateLabel(registro, todayISO())}
      subtitle={registro.review ? `“${registro.review}”` : details || undefined}
      trailing={<Stars rating={registro.rating} size="sm" />}
    />
  );
}

export function FollowedRegistroRow({ followed: { user, registro } }: { followed: FollowedRegistro }) {
  const href = useProfileLink(user.id);
  const review = registro.review && (registro.spoiler ? "Resenha com spoilers" : `“${registro.review}”`);
  return (
    <ListRow
      href={href}
      leading={<Avatar src={user.avatar_url} crop={user.avatar_crop} name={user.name} className="size-9" />}
      title={user.name}
      subtitle={review || (registro.status_after && GAME_STATUS_LABELS[registro.status_after]) || undefined}
      trailing={<Stars rating={registro.rating} size="sm" />}
    />
  );
}
