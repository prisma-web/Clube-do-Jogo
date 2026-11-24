"use client";

import { use, useState } from "react";
import { CloudOff, TicketX } from "lucide-react";
import { parseInviteInput } from "@clube-do-jogo/domain/invites";
import { useApp } from "@/components/app-provider";
import { useOpenNewClub } from "@/components/club/club-sheets";
import { InvitePreview, inviteBlockText } from "@/components/club/invite-preview";
import { BrandMark } from "@/components/ui/auth-frame";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Notice } from "@/components/ui/form";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { useDelayedFlag } from "@/hooks/use-delayed-flag";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { errorText } from "@/lib/club-rpc";
import { previewInvite, redeemInvite, type ClubInvitePreview } from "@/lib/invites";
import { createClient } from "@/lib/supabase/client";

function safeDecode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Same geometry as the preview, so it arrives without a jump. */
function PreviewSkeleton({ visible }: { visible: boolean }) {
  return (
    <div className={visible ? "flex flex-col items-center" : "invisible flex flex-col items-center"} aria-hidden>
      <Skeleton className="size-20 rounded-[30%]" />
      <Skeleton className="mt-5 h-4 w-44" />
      <Skeleton className="mt-2 h-8 w-56" />
      <Skeleton className="mt-4 h-8 w-40 rounded-button" />
      <Skeleton className="mt-5 h-5 w-48" />
      <Skeleton className="mt-2 h-4 w-28" />
    </div>
  );
}

/**
 * Invite landing (`/convite/<token>`, also reached with a code). Shows the club before anything else, even
 * signed out; joining needs an account, and signing up comes back here (`/entrar?next=`).
 */
export default function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const input = parseInviteInput(safeDecode(token));
  const { user, isDemo, sessionKnown } = useApp();
  const toast = useToast();
  const newClub = useOpenNewClub();
  const signedIn = Boolean(user) && !isDemo;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // A code can only be looked up signed in; a link token works for anyone.
  const canLookUp = Boolean(input) && sessionKnown && (input!.kind === "token" || signedIn);
  const query = useStaleQuery<ClubInvitePreview | null>(
    `invite-preview:${input?.value}:${signedIn ? user!.id : "anon"}`,
    () => previewInvite(createClient(), input!.value),
    canLookUp,
    { staleTime: 0, isEmpty: (preview) => preview === null },
  );
  const preview = query.data;
  const loading = Boolean(input) && preview === undefined && query.status !== "error" && (canLookUp || !sessionKnown);
  const skeletonVisible = useDelayedFlag(loading);
  const login = `/entrar?next=${encodeURIComponent(`/convite/${token}`)}`;

  async function join() {
    if (!preview || !input) return;
    if (preview.membership === "active") return newClub.open(preview.club.slug);
    setBusy(true);
    setError("");
    try {
      const joined = await redeemInvite(createClient(), input.value);
      toast.show({
        message: joined.already_member ? `Você já participa de ${joined.name}` : `Você entrou em ${joined.name}`,
      });
      newClub.open(joined.slug);
    } catch (reason) {
      setError(errorText(reason, "Não foi possível entrar no clube. Tente novamente."));
      setBusy(false);
    }
  }

  const blocked = preview ? inviteBlockText(preview) : null;
  return (
    <main className="relative isolate flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-bg px-5 py-[max(2rem,env(safe-area-inset-top))] text-label">
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-0 -z-10 h-[28rem] w-[min(48rem,160vw)] -translate-x-1/2 -translate-y-1/3 rounded-full bg-[radial-gradient(closest-side,color-mix(in_srgb,var(--accent)_22%,transparent),transparent)]"
      />
      <div className="w-full max-w-sm">
        <div className="card min-h-[26rem] px-5 py-7">
          {preview ? (
            <div className="space-y-6">
              <InvitePreview preview={preview} />
              {(blocked || error) && <Notice tone="error">{blocked || error}</Notice>}
              {signedIn ? (
                <Button
                  block
                  size="lg"
                  loading={busy || newClub.opening}
                  disabled={Boolean(blocked)}
                  onClick={() => void join()}
                >
                  {preview.membership === "active" ? "Abrir clube" : "Entrar no clube"}
                </Button>
              ) : (
                <div className="space-y-2">
                  <ButtonLink href={login} block size="lg">
                    Entrar no clube
                  </ButtonLink>
                  <p className="px-2 text-center text-footnote text-label-2">
                    Entre ou crie sua conta: depois você volta direto para este convite.
                  </p>
                </div>
              )}
            </div>
          ) : loading ? (
            <PreviewSkeleton visible={skeletonVisible} />
          ) : query.status === "error" ? (
            <EmptyState
              compact
              icon={<CloudOff />}
              title="Não foi possível abrir o convite"
              message={query.error?.message}
              action={
                <Button variant="tinted" onClick={() => void query.refresh()}>
                  Tentar de novo
                </Button>
              }
            />
          ) : input && input.kind === "code" && !signedIn ? (
            <EmptyState
              compact
              icon={<BrandMark className="size-14 rounded-[22%]" />}
              title="Entre para usar o código"
              message="Convites por código são conferidos com a sua conta. Depois de entrar, você volta para cá."
              action={<ButtonLink href={login}>Entrar ou criar conta</ButtonLink>}
            />
          ) : (
            <EmptyState
              compact
              icon={<TicketX />}
              title="Convite indisponível"
              message="Este convite não existe, expirou ou foi revogado. Peça um novo a quem convidou."
              action={
                <ButtonLink href={signedIn ? "/clubes" : "/"} variant="tinted">
                  {signedIn ? "Ver meus clubes" : "Conhecer o Clube do Jogo"}
                </ButtonLink>
              }
            />
          )}
        </div>
        <p className="mt-5 flex items-center justify-center gap-2 text-footnote text-label-2">
          <BrandMark className="size-5 rounded-[26%]" />
          Clube do Jogo
        </p>
      </div>
    </main>
  );
}
