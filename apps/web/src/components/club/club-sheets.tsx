"use client";

import { useEffect, useState } from "react";
import { useNavTarget } from "@/hooks/use-nav-target";
import { INVITE_CODE_FORMAT_ERROR, inviteCodeFieldValue, inviteJoinedMessage, parseInviteInput } from "@clube-do-jogo/domain/invites";
import { CLUB_NAME_MAX, CLUB_NAME_MIN, clubCreatedMessage, clubNameError, clubSlug, normalizeClubName } from "@clube-do-jogo/domain/club-admin";
import { createClub } from "@clube-do-jogo/data";
import { useAppPick } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/form";
import { DiscardGuard, Sheet } from "@/components/ui/sheet";
import { TextField } from "@/components/ui/text-field";
import { useToast } from "@/components/ui/toast";
import { useOnOpen } from "@/hooks/use-on-open";
import { errorText } from "@/lib/club-rpc";
import { previewInvite, redeemInvite, type ClubInvitePreview } from "@/lib/invites";
import { clubHomeHref } from "@/lib/sections";
import { createDataPort } from "@/lib/supabase/client";
import { lastPointerWasTouch } from "@/lib/keyboard";
import { InvitePreview, inviteBlockText } from "./invite-preview";

export function useOpenNewClub() {
  const { clubs, refresh } = useClub();
  const [pending, setPending] = useState<string | null>(null);
  const { go: openPending } = useNavTarget(pending ? clubHomeHref(pending) : null);
  const arrived = Boolean(pending && clubs.some((club) => club.slug === pending));
  useEffect(() => {
    if (!pending) return;
    const go = () => {
      setPending(null);
      openPending();
    };
    if (arrived) return go();
    const timer = window.setTimeout(go, 4000);
    return () => window.clearTimeout(timer);
  }, [arrived, openPending, pending]);
  return {
    opening: Boolean(pending),
    open: (slug: string) => {
      refresh();
      setPending(slug);
    },
  };
}

export function JoinClubSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { isDemo } = useAppPick("isDemo");
  const toast = useToast();
  const newClub = useOpenNewClub();
  const [code, setCode] = useState("");
  const [preview, setPreview] = useState<{ value: string; data: ClubInvitePreview } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useOnOpen(open, () => {
    setCode("");
    setPreview(null);
    setError("");
  });

  async function lookUp(event: React.FormEvent) {
    event.preventDefault();
    const input = parseInviteInput(code);
    if (!input) {
      setError(INVITE_CODE_FORMAT_ERROR);
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (isDemo) throw new Error("demo");
      const data = await previewInvite(createDataPort().database, input.value);
      if (!data) setError("Convite não encontrado. Confira o código com quem convidou.");
      else setPreview({ value: input.value, data });
    } catch (reason) {
      setError(
        isDemo
          ? "Entre com uma conta para usar um convite."
          : errorText(reason, "Não foi possível conferir este código. Tente novamente."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function join() {
    if (!preview) return;
    if (preview.data.membership === "active") {
      onOpenChange(false);
      newClub.open(preview.data.club.slug);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const joined = await redeemInvite(createDataPort().database, preview.value);
      toast.show({ message: inviteJoinedMessage(joined) });
      onOpenChange(false);
      newClub.open(joined.slug);
    } catch (reason) {
      setError(errorText(reason, "Não foi possível entrar no clube. Tente novamente."));
    } finally {
      setBusy(false);
    }
  }

  const blocked = preview ? inviteBlockText(preview.data) : null;
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Entrar com código"
      description={preview ? undefined : "Peça o código de 8 caracteres a quem convidou."}
    >
      {preview ? (
        <div className="space-y-5 pb-1 pt-2">
          <InvitePreview preview={preview.data} />
          {(blocked || error) && <Notice tone="error">{blocked || error}</Notice>}
          <div className="space-y-2">
            <Button block loading={busy} disabled={Boolean(blocked)} onClick={() => void join()}>
              {preview.data.membership === "active" ? "Abrir clube" : "Entrar no clube"}
            </Button>
            <Button
              block
              variant="plain"
              onClick={() => {
                setPreview(null);
                setError("");
              }}
            >
              Usar outro código
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={lookUp} className="space-y-4 pt-1">
          <DiscardGuard value={code} />
          <TextField
            label="Código do convite"
            value={code}
            onChange={(event) =>
              setCode(inviteCodeFieldValue(event.target.value))
            }
            placeholder="K7QX-M2PA"
            autoCapitalize="characters"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            autoFocus={!lastPointerWasTouch()}
            className="tabular text-center text-title3 tracking-[0.16em]"
            hint="Também dá para colar o link do convite."
            error={error || undefined}
          />
          <Button type="submit" block loading={busy} disabled={!code.trim()}>
            Continuar
          </Button>
        </form>
      )}
    </Sheet>
  );
}

export function CreateClubSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { isDemo } = useAppPick("isDemo");
  const toast = useToast();
  const newClub = useOpenNewClub();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useOnOpen(open, () => {
    setName("");
    setError("");
  });

  async function create(event: React.FormEvent) {
    event.preventDefault();
    const clubName = normalizeClubName(name);
    const invalid = clubNameError(clubName);
    if (invalid) {
      setError(invalid);
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (isDemo) throw new Error("Entre com uma conta para criar clubes.");
      const created = await createClub(createDataPort().database, clubName, clubSlug(clubName, crypto.randomUUID()));
      setName("");
      toast.show({ message: clubCreatedMessage(clubName) });
      onOpenChange(false);
      newClub.open(created.slug);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível criar o clube.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Criar clube"
    >
      <form onSubmit={create} className="space-y-5 pt-1">
        <DiscardGuard value={name} />
        <TextField
          label="Nome do clube"
          required
          minLength={CLUB_NAME_MIN}
          maxLength={CLUB_NAME_MAX}
          value={name}
          autoFocus={!lastPointerWasTouch()}
          onChange={(event) => setName(event.target.value)}
          error={error || undefined}
        />
        <Button type="submit" block loading={busy || newClub.opening}>
          Criar clube
        </Button>
      </form>
    </Sheet>
  );
}
