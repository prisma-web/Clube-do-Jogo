"use client";

import { useState } from "react";
import type { DataSupabaseClient } from "@clube-do-jogo/data";
import { Copy, Link2, Share2 } from "lucide-react";
import {
  DEFAULT_INVITE_EXPIRY_SECONDS,
  INVITE_EXPIRY_OPTIONS,
  INVITE_USE_OPTIONS,
} from "@clube-do-jogo/domain/invites";
import { Button } from "@/components/ui/button";
import { Chip, ChipRow } from "@/components/ui/chip";
import { Notice } from "@/components/ui/form";
import { Sheet } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { errorText } from "@/lib/club-rpc";
import {
  canShare,
  copyText,
  createInvite,
  inviteExpiryText,
  inviteUrl,
  inviteUsesText,
  shareInvite,
  type CreatedClubInvite,
} from "@/lib/invites";

/** The link and code of an invite, which exist only in the answer to its creation. */
export interface InviteSecret {
  url: string;
  code: string | null;
}

/**
 * Invites created in this session, by id: the server keeps only hashes, so the list can offer "copiar"
 * again only for these (until the page is reloaded).
 */
export const createdInvites = new Map<string, InviteSecret>();

/** Copy link, copy code and share (Web Share API when the browser has it). */
export function InviteActions({ secret, clubName }: { secret: InviteSecret; clubName: string }) {
  const toast = useToast();
  const copy = async (text: string, done: string) => {
    const copied = await copyText(text);
    toast.show(
      copied ? { message: done } : { message: "Não foi possível copiar. Selecione e copie o texto.", tone: "error" },
    );
  };
  return (
    <div className="space-y-2">
      <Button block onClick={() => void copy(secret.url, "Link copiado")}>
        <Link2 aria-hidden />
        Copiar link
      </Button>
      <div className={secret.code && canShare() ? "grid grid-cols-2 gap-2" : "grid gap-2"}>
        {secret.code && (
          <Button variant="tinted" onClick={() => void copy(secret.code!, "Código copiado")}>
            <Copy aria-hidden />
            Copiar código
          </Button>
        )}
        {canShare() && (
          <Button
            variant="tinted"
            onClick={async () => {
              const result = await shareInvite({ url: secret.url, clubName, code: secret.code });
              if (result === "unsupported") void copy(secret.url, "Link copiado");
            }}
          >
            <Share2 aria-hidden />
            Compartilhar
          </Button>
        )}
      </div>
    </div>
  );
}

/** The invite as it is handed over: the code in large type and the link, both selectable. */
export function InviteCard({ secret }: { secret: InviteSecret }) {
  return (
    <div className="card overflow-hidden">
      {secret.code && (
        <div className="px-4 pb-3 pt-4 text-center">
          <p className="text-footnote font-medium text-label-2">Código</p>
          <p className="tabular mt-1 select-all font-mono text-title1 font-semibold tracking-[0.14em] text-label">
            {secret.code}
          </p>
        </div>
      )}
      <div className={secret.code ? "px-4 py-3 hairline-t" : "px-4 py-3"}>
        <p className="text-footnote font-medium text-label-2">Link</p>
        <p className="mt-0.5 select-all break-all text-subhead text-label">{secret.url}</p>
      </div>
    </div>
  );
}

/**
 * New invite, Discord style: how long it lasts, how many times it can be used and whether it also has a
 * short code. After creating, the same sheet shows the link and the code with copy and share.
 */
export function CreateInviteSheet({
  open,
  onOpenChange,
  supabase,
  clubId,
  clubName,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  supabase: DataSupabaseClient;
  clubId: string;
  clubName: string;
  onCreated: (invite: CreatedClubInvite) => void;
}) {
  const [expiresIn, setExpiresIn] = useState<number | null>(DEFAULT_INVITE_EXPIRY_SECONDS);
  const [maxUses, setMaxUses] = useState<number | null>(null);
  const [withCode, setWithCode] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<{ invite: CreatedClubInvite; secret: InviteSecret } | null>(null);
  // Each opening starts a new invite with the defaults.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setCreated(null);
      setError("");
      setExpiresIn(DEFAULT_INVITE_EXPIRY_SECONDS);
      setMaxUses(null);
      setWithCode(true);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const invite = await createInvite(supabase, clubId, { expiresIn, maxUses, withCode });
      const secret = { url: inviteUrl(invite.path || `/convite/${invite.token}`), code: invite.code_display };
      createdInvites.set(invite.id, secret);
      setCreated({ invite, secret });
      onCreated(invite);
    } catch (reason) {
      setError(errorText(reason, "Não foi possível criar o convite."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={created ? "Convite criado" : "Novo convite"}
      description={created ? `Para ${clubName}` : undefined}
    >
      {created ? (
        <div className="space-y-4 pt-1">
          <InviteCard secret={created.secret} />
          <p className="px-1 text-center text-footnote text-label-2">
            {inviteExpiryText(created.invite.expires_at)} · {inviteUsesText(0, created.invite.max_uses)}
          </p>
          <InviteActions secret={created.secret} clubName={clubName} />
          <p className="px-1 text-center text-footnote text-label-2">
            Guarde o link ou o código agora: por segurança, eles não ficam salvos para consulta depois.
          </p>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-5 pt-1">
          <div>
            <p className="mb-1 px-1 text-footnote font-medium text-label-2">Expira em</p>
            <ChipRow label="Validade do convite" exclusive>
              {INVITE_EXPIRY_OPTIONS.map((option) => (
                <Chip
                  key={String(option.seconds)}
                  role="radio"
                  selected={option.seconds === expiresIn}
                  onClick={() => setExpiresIn(option.seconds)}
                  className="h-11"
                >
                  {option.label}
                </Chip>
              ))}
            </ChipRow>
          </div>
          <div>
            <p className="mb-1 px-1 text-footnote font-medium text-label-2">Número de usos</p>
            <ChipRow label="Número de usos" exclusive>
              {INVITE_USE_OPTIONS.map((option) => (
                <Chip
                  key={String(option.uses)}
                  role="radio"
                  selected={option.uses === maxUses}
                  onClick={() => setMaxUses(option.uses)}
                  className="h-11"
                >
                  {option.label}
                </Chip>
              ))}
            </ChipRow>
          </div>
          <div className="card flex min-h-[3.75rem] items-center gap-3 px-4 py-2">
            <div className="min-w-0 flex-1">
              <p className="text-body text-label">Incluir código curto</p>
              <p className="text-subhead text-label-2">8 caracteres para digitar, como K7QX-M2PA.</p>
            </div>
            <Switch checked={withCode} onCheckedChange={setWithCode} label="Incluir código curto" />
          </div>
          {error && <Notice tone="error">{error}</Notice>}
          <Button type="submit" block loading={busy}>
            Criar convite
          </Button>
        </form>
      )}
    </Sheet>
  );
}
