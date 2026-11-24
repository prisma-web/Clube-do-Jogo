"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { getBrowserSiteUrl } from "@/lib/site-url";
import { loginReturnPath } from "@/lib/redirects";
import { Captcha } from "./captcha";
import { useHydrated } from "@/hooks/use-hydrated";
import { AuthFrame, BrandMark } from "./ui/auth-frame";
import { Button } from "./ui/button";
import { Segmented } from "./ui/segmented";
import { Notice } from "./ui/form";
import { TextField } from "./ui/text-field";

const OAUTH_PROVIDERS = [
  { id: "google", label: "Entrar com Google" },
  { id: "discord", label: "Entrar com Discord" },
] as const;
type OAuthProvider = (typeof OAUTH_PROVIDERS)[number]["id"];

let enabledProvidersRequest: Promise<OAuthProvider[]> | undefined;
/** Only offers providers enabled in Supabase Auth; a disabled one ends on a raw JSON error page. */
function loadEnabledProviders() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return Promise.resolve([]);
  enabledProvidersRequest ||= fetch(`${url}/auth/v1/settings`, {
    headers: { apikey: key },
  })
    .then((response) => (response.ok ? response.json() : null))
    .then((settings: { external?: Record<string, boolean> } | null) =>
      OAUTH_PROVIDERS.map(({ id }) => id).filter(
        (id) => settings?.external?.[id] === true,
      ),
    )
    .catch(() => {
      enabledProvidersRequest = undefined;
      return [];
    });
  return enabledProvidersRequest;
}

const authMessagesByCode = new Map([
  ["invalid_credentials", "E-mail ou senha incorretos."],
  [
    "email_not_confirmed",
    "Confirme seu e-mail pelo link que enviamos antes de entrar.",
  ],
  ["user_already_exists", "Este e-mail já está cadastrado."],
  ["email_exists", "Este e-mail já está cadastrado."],
  ["weak_password", "A senha precisa ser mais forte."],
  ["captcha_failed", "Confirme a verificação de segurança e tente novamente."],
  [
    "over_request_rate_limit",
    "Muitas tentativas seguidas. Espere um minuto e tente de novo.",
  ],
  [
    "over_email_send_rate_limit",
    "Muitas tentativas seguidas. Espere um minuto e tente de novo.",
  ],
]);

const authMessagesByProse: Array<[RegExp, string]> = [
  [/invalid login|invalid credentials/i, "E-mail ou senha incorretos."],
  [
    /email not confirmed|not confirmed/i,
    "Confirme seu e-mail pelo link que enviamos antes de entrar.",
  ],
  [/already registered|user already/i, "Este e-mail já está cadastrado."],
  [/captcha/i, "Confirme a verificação de segurança e tente novamente."],
  [
    /rate limit|too many requests/i,
    "Muitas tentativas seguidas. Espere um minuto e tente de novo.",
  ],
  [
    /network|failed to fetch|connect/i,
    "Não foi possível conectar. Tente novamente.",
  ],
];

function errorField(error: unknown, name: string) {
  if (!error || typeof error !== "object" || !(name in error)) return "";
  const value = (error as Record<string, unknown>)[name];
  return typeof value === "string" ? value : "";
}

/** Keys on Supabase's stable error code, keeping the prose match for older response shapes. */
function authMessage(error: unknown, fallback: string) {
  const mapped = authMessagesByCode.get(
    errorField(error, "code") || errorField(error, "error_code"),
  );
  if (mapped) return mapped;
  const message = errorField(error, "message");
  if (/password/i.test(message) && /short|weak|length/i.test(message))
    return "A senha precisa ser mais forte.";
  for (const [pattern, sentence] of authMessagesByProse)
    if (pattern.test(message)) return sentence;
  return fallback;
}

export function AuthScreen({ loading = false }: { loading?: boolean }) {
  const supabase = createClient();
  const hydrated = useHydrated();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaReset, setCaptchaReset] = useState(0);
  const [providers, setProviders] = useState<OAuthProvider[]>([]);
  const [unconfirmedEmail, setUnconfirmedEmail] = useState("");

  useEffect(() => {
    let active = true;
    void loadEnabledProviders().then((enabled) => {
      if (active) setProviders(enabled);
    });
    return () => {
      active = false;
    };
  }, []);

  // Abrindo o app com sessão: só o fundo do tema e, se demorar, a marca (como uma launch screen).
  // Nada de skeleton do formulário: quem já está dentro nunca vê a tela de entrada piscar.
  if (loading) {
    return (
      <main
        role="status"
        aria-label="Abrindo o Clube do Jogo"
        className="grid min-h-dvh place-items-center bg-bg"
      >
        <BrandMark className="ui-skeleton size-16 rounded-[22%]" />
      </main>
    );
  }

  const captchaPending = Boolean(
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && !captchaToken,
  );

  function resetCaptcha() {
    setCaptchaToken("");
    setCaptchaReset((value) => value + 1);
  }

  /** Callback URL for e-mail links and OAuth, carrying the page the sign-in started from. */
  function callbackUrl() {
    return `${getBrowserSiteUrl()}/auth/callback?next=${encodeURIComponent(loginReturnPath(window.location))}`;
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setMessage("");
    setUnconfirmedEmail("");
    try {
      if (mode === "login") {
        const { error: authError } = await supabase.auth.signInWithPassword({
          email,
          password,
          options: { captchaToken },
        });
        if (authError) throw authError;
        window.location.assign(loginReturnPath(window.location));
      } else {
        const { data, error: authError } = await supabase.auth.signUp({
          email,
          password,
          options: {
            captchaToken,
            data: { name: email.split("@")[0] },
            emailRedirectTo: callbackUrl(),
          },
        });
        if (authError) throw authError;
        // Projects without e-mail confirmation return a session right away: go straight in.
        if (data.session) {
          window.location.assign(loginReturnPath(window.location));
          return;
        }
        // For an address that already has an account, Supabase answers with a user that has
        // no identities and sends no e-mail (it does not reveal which addresses exist).
        if (data.user && data.user.identities?.length === 0) {
          setMode("login");
          setMessage(
            "Este e-mail já tem uma conta. Entre com sua senha ou use “Esqueci minha senha”.",
          );
          return;
        }
        setUnconfirmedEmail(email);
        setMessage(
          `Enviamos um link de confirmação para ${email}. Abra-o neste ou em outro aparelho para ativar sua conta.`,
        );
      }
    } catch (authError) {
      if (
        errorField(authError, "code") === "email_not_confirmed" ||
        /not confirmed/i.test(errorField(authError, "message"))
      )
        setUnconfirmedEmail(email);
      setError(
        authMessage(
          authError,
          "Não foi possível autenticar. Confira seus dados e tente novamente.",
        ),
      );
    } finally {
      setSubmitting(false);
      resetCaptcha();
    }
  }

  async function resendConfirmation() {
    setSubmitting(true);
    setError("");
    try {
      const { error: resendError } = await supabase.auth.resend({
        type: "signup",
        email: unconfirmedEmail,
        options: { captchaToken, emailRedirectTo: callbackUrl() },
      });
      if (resendError) throw resendError;
      setUnconfirmedEmail("");
      setMessage("Enviamos um novo link de confirmação para o seu e-mail.");
    } catch (resendError) {
      setError(
        authMessage(
          resendError,
          "Não foi possível reenviar agora. Tente novamente em alguns minutos.",
        ),
      );
    } finally {
      setSubmitting(false);
      resetCaptcha();
    }
  }

  const signup = mode === "signup";
  function switchMode(next: "login" | "signup") {
    setMode(next);
    setError("");
    setMessage("");
    setUnconfirmedEmail("");
  }
  return (
    <AuthFrame
      title={
        <>
          <span className="min-[900px]:hidden">Clube do Jogo</span>
          <span className="hidden min-[900px]:inline">{signup ? "Crie sua conta" : "Boas-vindas de volta"}</span>
        </>
      }
      subtitle={
        <>
          <span className="min-[900px]:hidden">Um jogo por ciclo. Muitas histórias para compartilhar.</span>
          <span className="hidden min-[900px]:inline">
            {signup ? "Para votar, registrar jogos e participar dos clubes." : "Entre para continuar de onde parou."}
          </span>
        </>
      }
      footer={
        <p className="text-footnote text-label-3">
          Ao continuar você aceita os{" "}
          <Link className="text-label-2 underline underline-offset-2" href="/legal/termos">
            Termos
          </Link>{" "}
          e a{" "}
          <Link className="text-label-2 underline underline-offset-2" href="/legal/privacidade">
            Privacidade
          </Link>
          .
        </p>
      }
    >
      <Segmented
        label="Entrar ou criar conta"
        value={mode}
        onChange={switchMode}
        options={[
          { value: "login", label: "Entrar" },
          { value: "signup", label: "Criar conta" },
        ]}
        className="flex w-full"
      />
      {(error || message) && (
        <Notice tone={error ? "error" : "success"} className="mt-5">
          {error || message}
          {unconfirmedEmail && (
            <button
              type="button"
              disabled={submitting || captchaPending}
              onClick={() => void resendConfirmation()}
              className="mt-1.5 block min-h-11 font-semibold text-accent-text disabled:opacity-40"
            >
              Reenviar link de confirmação
            </button>
          )}
        </Notice>
      )}
      {/* method="post": a native submit (before hydration, or by a password manager) must
          never put the credentials in the URL, history or server logs. */}
      <form method="post" onSubmit={submit} className="mt-6 space-y-4">
        <TextField
          label="E-mail"
          type="email"
          name="email"
          autoComplete="username"
          inputMode="email"
          autoCapitalize="none"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="voce@exemplo.com"
        />
        <div>
          <TextField
            label="Senha"
            placeholder={signup ? "Pelo menos 12 caracteres" : "Sua senha"}
            type="password"
            name="password"
            autoComplete={signup ? "new-password" : "current-password"}
            required
            minLength={signup ? 12 : 1}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {!signup && (
            <div className="mt-1 flex justify-end">
              <Link
                href="/recuperar-senha"
                className="hit inline-flex min-h-8 items-center px-4 text-footnote font-medium text-accent-text"
              >
                Esqueci minha senha
              </Link>
            </div>
          )}
        </div>
        <Captcha onToken={setCaptchaToken} resetKey={captchaReset} />
        <Button
          type="submit"
          block
          size="lg"
          loading={submitting}
          disabled={!hydrated || captchaPending}
          className={signup ? "mt-2" : undefined}
        >
          {signup ? "Criar conta" : "Entrar"}
        </Button>
      </form>
      {providers.length > 0 && (
        <div className="mt-6">
          <div className="flex items-center gap-3 text-footnote text-label-3">
            <span className="h-px flex-1 bg-separator" />
            ou
            <span className="h-px flex-1 bg-separator" />
          </div>
          <div className="mt-4 space-y-2">
            {OAUTH_PROVIDERS.filter(({ id }) => providers.includes(id)).map(({ id, label }) => (
              <Button
                key={id}
                variant="gray"
                block
                disabled={submitting}
                onClick={async () => {
                  setSubmitting(true);
                  setError("");
                  const { error } = await supabase.auth.signInWithOAuth({
                    provider: id,
                    options: { redirectTo: callbackUrl() },
                  });
                  if (error) {
                    setError("Este login está indisponível. Use e-mail e senha.");
                    setSubmitting(false);
                  }
                }}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>
      )}
    </AuthFrame>
  );
}
