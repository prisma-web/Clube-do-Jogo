"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { safeNext } from "@/lib/redirects";
import { releaseBrowserPush } from "@/lib/push-client";
import { useHydrated } from "@/hooks/use-hydrated";

type Factor = { id: string; friendly_name?: string | null };

function verifyMessage(error: unknown) {
  const status = (error as { status?: number })?.status;
  const code = (error as { code?: string })?.code;
  if (status === 429 || code === "over_request_rate_limit")
    return "Muitas tentativas. Aguarde um minuto e tente de novo.";
  if (code === "mfa_verification_failed" || code === "mfa_challenge_expired")
    return "Código inválido ou expirado. Confira o aplicativo e tente novamente.";
  return "Não foi possível verificar agora. Tente novamente.";
}

export default function Verify() {
  const hydrated = useHydrated();
  const [factors, setFactors] = useState<Factor[] | null>(null);
  const [factorId, setFactorId] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    void createClient()
      .auth.mfa.listFactors()
      .then(({ data, error: listError }) => {
        if (!alive) return;
        if (listError) {
          setError(
            "Não foi possível carregar seus autenticadores. Recarregue a página.",
          );
          setFactors([]);
          return;
        }
        const verified = data.totp.filter(
          (factor) => factor.status === "verified",
        );
        setFactors(verified);
        setFactorId(verified[0]?.id ?? "");
      });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <main className="mx-auto max-w-md space-y-5 p-6">
      <h1 className="text-2xl font-bold">Confirme sua identidade</h1>
      <p>Digite o código de seis dígitos do seu aplicativo autenticador.</p>
      <form
        method="post"
        className="space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!factorId) return;
          setBusy(true);
          setError("");
          try {
            const result = await createClient().auth.mfa.challengeAndVerify({
              factorId,
              code,
            });
            if (result.error) throw result.error;
            window.location.assign(
              safeNext(new URLSearchParams(location.search).get("next")),
            );
          } catch (verifyError) {
            setCode("");
            setError(verifyMessage(verifyError));
          } finally {
            setBusy(false);
          }
        }}
      >
        {factors && factors.length > 1 && (
          <label className="block">
            Autenticador
            <select
              className="mt-2 block w-full rounded-lg bg-white/10 p-3"
              value={factorId}
              onChange={(event) => setFactorId(event.target.value)}
            >
              {factors.map((factor, index) => (
                <option key={factor.id} value={factor.id}>
                  {factor.friendly_name || `Autenticador ${index + 1}`}
                </option>
              ))}
            </select>
          </label>
        )}
        {factors && factors.length === 0 && !error && (
          <p>Nenhum autenticador ativo nesta conta. Saia e entre novamente.</p>
        )}
        <label className="block">
          Código de seis dígitos
          <input
            className="mt-2 block w-full rounded-lg bg-white/10 p-3 tracking-[0.3em]"
            required
            pattern="[0-9]{6}"
            maxLength={6}
            autoComplete="one-time-code"
            inputMode="numeric"
            value={code}
            onChange={(event) =>
              setCode(event.target.value.replace(/\D/g, "").slice(0, 6))
            }
          />
        </label>
        <button
          type="submit"
          disabled={!hydrated || busy || !factorId || code.length !== 6}
          className="rounded-lg bg-violet-600 px-4 py-3 disabled:opacity-50"
        >
          {busy ? "Verificando…" : "Verificar"}
        </button>
      </form>
      <p role="alert">{error}</p>
      <button
        type="button"
        onClick={async () => {
          await releaseBrowserPush();
          await createClient().auth.signOut();
          location.assign("/entrar");
        }}
      >
        Sair desta conta
      </button>
    </main>
  );
}
