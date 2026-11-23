"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { getBrowserSiteUrl } from "@/lib/site-url";
import { Captcha } from "@/components/captcha";
import { useHydrated } from "@/hooks/use-hydrated";

export default function Recovery() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState("");
  const [reset, setReset] = useState(0);
  const hydrated = useHydrated();
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const { error } = await createClient().auth.resetPasswordForEmail(email, {
        captchaToken: token,
        redirectTo: `${getBrowserSiteUrl()}/auth/callback?next=/conta/seguranca`,
      });
      if (error) throw error;
      setMessage("Se a conta existir, enviaremos um link de recuperação.");
    } catch {
      setMessage(
        "Não foi possível enviar agora. Tente novamente em alguns minutos.",
      );
    } finally {
      setBusy(false);
      setToken("");
      setReset((value) => value + 1);
    }
  }
  return (
    <main className="mx-auto max-w-md p-8">
      <h1 className="text-2xl font-bold">Recuperar senha</h1>
      <form method="post" className="mt-6 space-y-4" onSubmit={submit}>
        <label className="block">
          E-mail
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-2 h-12 w-full rounded-lg border border-white/20 bg-white/5 px-3"
          />
        </label>
        <Captcha onToken={setToken} resetKey={reset} />
        <button
          type="submit"
          disabled={
            !hydrated ||
            busy ||
            Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && !token)
          }
          className="rounded-lg bg-violet-600 px-4 py-3 disabled:opacity-50"
        >
          Enviar link
        </button>
        <p role="status">{message}</p>
      </form>
    </main>
  );
}
