"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSelectableThemes, type ThemeId } from "@clube-do-jogo/domain/themes";
import { maskInviteCodeInput, parseInviteInput } from "@clube-do-jogo/domain/invites";
import { useApp } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/form";
import { Sheet } from "@/components/ui/sheet";
import { TextField } from "@/components/ui/text-field";
import { useToast } from "@/components/ui/toast";
import { clubErrorMessage } from "@/lib/club-errors";
import { errorText } from "@/lib/club-rpc";
import { previewInvite, redeemInvite, type ClubInvitePreview } from "@/lib/invites";
import { clubHomeHref } from "@/lib/sections";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { InvitePreview, inviteBlockText } from "./invite-preview";

/**
 * Opens a club the person has just joined or created. The club list is refreshed first and the navigation
 * waits for the club to be in it (up to 4 s), so the club screen never flashes "clube indisponível".
 */
export function useOpenNewClub() {
  const { clubs, refresh } = useClub();
  const router = useRouter();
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

/** URL slug: ASCII letters and digits from the name, or a neutral base for other scripts. */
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

/**
 * "Entrar com código": the person types the 8-character code (or pastes an invite link), sees which club
 * it is and who invited, and only then joins.
 */
export function JoinClubSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { isDemo } = useApp();
  const toast = useToast();
  const newClub = useOpenNewClub();
  const [code, setCode] = useState("");
  const [preview, setPreview] = useState<{ value: string; data: ClubInvitePreview } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setCode("");
      setPreview(null);
      setError("");
    }
  }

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
          <TextField
            label="Código do convite"
            value={code}
            // A pasted link or token is kept as it is; typing a code gets the XXXX-XXXX mask.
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
            autoFocus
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

/** "Criar clube": name and theme. Whoever creates is the owner; the avatar is the monogram on the theme's accent. */
export function CreateClubSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { isDemo, unlockedThemeIds } = useApp();
  const toast = useToast();
  const newClub = useOpenNewClub();
  const themes = getSelectableThemes(unlockedThemeIds);
  const [name, setName] = useState("");
  const [theme, setTheme] = useState<ThemeId>("original");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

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
      // The theme is a club setting; if saving it fails the club still exists with the default theme.
      if (theme !== "original")
        await supabase.from("club_settings").update({ active_theme: theme }).eq("club_id", created.id);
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
      description="Você vira o dono e convida quem quiser."
    >
      <form onSubmit={create} className="space-y-5 pt-1">
        <TextField
          label="Nome do clube"
          required
          minLength={2}
          maxLength={80}
          value={name}
          autoFocus
          onChange={(event) => setName(event.target.value)}
          error={error || undefined}
        />
        <fieldset>
          <legend className="mb-1.5 px-1 text-footnote font-medium text-label-2">Tema do clube</legend>
          <div role="radiogroup" aria-label="Tema do clube" className="grid grid-cols-3 gap-2">
            {themes.map((item) => {
              const selected = item.id === theme;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setTheme(item.id)}
                  className={cn(
                    "flex min-h-[4.5rem] flex-col items-center justify-center gap-2 rounded-control bg-fill-3 px-2 py-2.5 text-footnote transition-colors",
                    selected
                      ? "font-semibold text-label shadow-[inset_0_0_0_2px_var(--accent)]"
                      : "text-label-2 hover:bg-fill-2",
                  )}
                >
                  {/* The theme's own colors, as data: the three swatches the theme list defines. */}
                  <span aria-hidden className="flex">
                    {item.colors.map((color, index) => (
                      <span
                        key={index}
                        style={{ background: color }}
                        className="-ml-1.5 size-5 rounded-full shadow-[0_0_0_1.5px_var(--bg)] first:ml-0"
                      />
                    ))}
                  </span>
                  <span className="max-w-full truncate">{item.name}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 px-1 text-footnote text-label-2">Dá para trocar depois nas configurações do clube.</p>
        </fieldset>
        <Button type="submit" block loading={busy || newClub.opening}>
          Criar clube
        </Button>
      </form>
    </Sheet>
  );
}
