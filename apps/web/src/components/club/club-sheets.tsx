"use client";

import { useEffect, useState } from "react";
import { useAppRouter } from "@/hooks/use-app-router";
import { maskInviteCodeInput, parseInviteInput } from "@clube-do-jogo/domain/invites";
import { useApp } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/form";
import { DiscardGuard, Sheet } from "@/components/ui/sheet";
import { TextField } from "@/components/ui/text-field";
import { useToast } from "@/components/ui/toast";
import { useOnOpen } from "@/hooks/use-on-open";
import { clubErrorMessage } from "@/lib/club-errors";
import { errorText } from "@/lib/club-rpc";
import { previewInvite, redeemInvite, type ClubInvitePreview } from "@/lib/invites";
import { clubHomeHref } from "@/lib/sections";
import { createClient } from "@/lib/supabase/client";
import { lastPointerWasTouch } from "@/lib/keyboard";
import { cn } from "@/lib/utils";
import { InvitePreview, inviteBlockText } from "./invite-preview";

export function useOpenNewClub() {
  const { clubs, refresh } = useClub();
  const router = useAppRouter();
  const [pending, setPending] = useState<string | null>(null);
  const arrived = Boolean(pending && clubs.some((club) => club.slug === pending));
  useEffect(() => {
    if (!pending) return;
    const go = () => {
      setPending(null);
      router.push(clubHomeHref(pending));
    };
    if (arrived) return go();
    const timer = window.setTimeout(go, 4000);
    return () => window.clearTimeout(timer);
  }, [arrived, pending, router]);
  return {
    opening: Boolean(pending),
    open: (slug: string) => {
      refresh();
      setPending(slug);
    },
  };
}

function clubSlug(name: string) {
  const base = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 45)
    .replace(/-$/, "");
  return `${base.length >= 3 ? base : "clube"}-${crypto.randomUUID().slice(0, 8)}`;
}

export function JoinClubSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { isDemo } = useApp();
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
      setError("Confira o código: são 8 letras e números, como K7QX-M2PA.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (isDemo) throw new Error("demo");
      const data = await previewInvite(createClient(), input.value);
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
      const joined = await redeemInvite(createClient(), preview.value);
      toast.show({
        message: joined.already_member ? `Você já participa de ${joined.name}` : `Você entrou em ${joined.name}`,
      });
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
              setCode(
                /[/_]|.{12,}/.test(event.target.value)
                  ? event.target.value.trim()
                  : maskInviteCodeInput(event.target.value),
              )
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
  const { isDemo } = useApp();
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
    const clubName = name.trim().replace(/\s+/g, " ");
    if (clubName.length < 2) {
      setError("O nome do clube precisa ter pelo menos 2 caracteres.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (isDemo) throw new Error("Entre com uma conta para criar clubes.");
      const supabase = createClient();
      const { data, error: failure } = await supabase.rpc("create_club", {
        club_name: clubName,
        club_slug: clubSlug(clubName),
      });
      if (failure) throw new Error(clubErrorMessage(failure, "Não foi possível criar o clube. Tente novamente."));
      const created = data as { id: string; slug: string };
      setName("");
      toast.show({ message: `${clubName} criado. Convide o pessoal!` });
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
          minLength={2}
          maxLength={80}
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
