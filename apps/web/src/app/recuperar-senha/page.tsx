"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { getBrowserSiteUrl } from "@/lib/site-url";
import { Captcha } from "@/components/captcha";
import { useHydrated } from "@/hooks/use-hydrated";
import { AuthFrame } from "@/components/ui/auth-frame";
import { Button, ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/form";
import { TextField } from "@/components/ui/text-field";

export default function Recovery() {
  const [email, setEmail] = useState("");
  const [result, setResult] = useState<{ tone: "success" | "error"; text: string } | null>(null);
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
      setResult({
        tone: "success",
        text: "Se a conta existir, enviaremos um link de recuperação.",
      });
    } catch {
      setResult({
        tone: "error",
        text: "Não foi possível enviar agora. Tente novamente em alguns minutos.",
      });
    } finally {
      setBusy(false);
      setToken("");
      setReset((value) => value + 1);
    }
  }
  return (
    <AuthFrame
      title="Recuperar senha"
      subtitle="Enviamos um link para você criar uma senha nova."
      footer={
        <ButtonLink href="/entrar" variant="plain">
          Voltar para entrar
        </ButtonLink>
      }
    >
      <form method="post" className="space-y-4" onSubmit={submit}>
        <TextField
          label="E-mail"
          type="email"
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="voce@exemplo.com"
        />
        <Captcha onToken={setToken} resetKey={reset} />
        <Button
          type="submit"
          block
          size="lg"
          loading={busy}
          disabled={!hydrated || Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && !token)}
        >
          Enviar link
        </Button>
        {result && <Notice tone={result.tone}>{result.text}</Notice>}
      </form>
    </AuthFrame>
  );
}
