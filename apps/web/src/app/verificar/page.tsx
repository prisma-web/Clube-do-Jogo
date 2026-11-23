"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { safeNext } from "@/lib/redirects";
import { releaseBrowserPush } from "@/lib/push-client";
import { useHydrated } from "@/hooks/use-hydrated";
export default function Verify() {
  const hydrated = useHydrated();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <main className="mx-auto max-w-md space-y-5 p-6">
      <h1 className="text-2xl font-bold">Confirme sua identidade</h1>
      <p>Digite o código do seu aplicativo autenticador.</p>
      <form
        method="post"
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            const db = createClient();
            const { data, error } = await db.auth.mfa.listFactors();
            if (error) throw error;
            const factor = data.totp.find((f) => f.status === "verified");
            if (!factor) throw Error("Missing factor");
            const result = await db.auth.mfa.challengeAndVerify({
              factorId: factor.id,
              code,
            });
            if (result.error) throw result.error;
            window.location.assign(
              safeNext(new URLSearchParams(location.search).get("next")),
            );
          } catch {
            setError("Código inválido ou expirado. Tente novamente.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="block">
          Código de seis dígitos
          <input
            className="mt-2 block w-full rounded-lg bg-white/10 p-3"
            required
            pattern="[0-9]{6}"
            autoComplete="one-time-code"
            inputMode="numeric"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </label>
        <button
          type="submit"
          disabled={!hydrated || busy}
          className="rounded-lg bg-violet-600 px-4 py-3"
        >
          Verificar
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
