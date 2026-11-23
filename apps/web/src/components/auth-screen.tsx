"use client";

import { useEffect, useState } from "react";
import { Gamepad2, Mail, LockKeyhole } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getBrowserSiteUrl } from "@/lib/site-url";
import { Skeleton } from "./ui/skeleton";
import { loginReturnPath } from "@/lib/redirects";
import Link from "@/components/app-link";
import { Captcha } from "./captcha";
import { useHydrated } from "@/hooks/use-hydrated";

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

  if (loading) {
    return (
      <main className="grid min-h-dvh place-items-center bg-[#08080a] p-5">
        <div className="w-full max-w-sm space-y-5">
          <Skeleton className="mx-auto size-16 rounded-2xl" />
          <Skeleton className="mx-auto h-8 w-48" />
          <Skeleton className="h-80 w-full rounded-3xl" />
        </div>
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

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-[#08080a] px-5 py-[max(2rem,env(safe-area-inset-top))] text-white">
      <div className="pointer-events-none absolute -left-24 top-0 size-72 rounded-full bg-violet-700/15 blur-[100px]" />
      <div className="pointer-events-none absolute -right-24 bottom-0 size-72 rounded-full bg-fuchsia-700/10 blur-[100px]" />
      <div className="relative w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 grid size-16 place-items-center rounded-[20px] bg-gradient-to-br from-violet-500 to-fuchsia-600 shadow-xl shadow-violet-950/60">
            <Gamepad2 className="size-8" />
          </div>
          <h1 className="text-3xl font-black tracking-tight">Clube do Jogo</h1>
          <p className="mx-auto mt-2 max-w-xs text-sm leading-relaxed text-zinc-400">
            Um jogo por mês. Muitas histórias para compartilhar.
          </p>
        </div>
        <div className="rounded-[28px] border border-white/10 bg-white/[0.035] p-5 shadow-2xl backdrop-blur-xl">
          <h2 className="text-xl font-extrabold">
            {mode === "login" ? "Boas-vindas de volta" : "Entre para o clube"}
          </h2>
          <p className="mt-1 text-sm text-zinc-500">
            {mode === "login"
              ? "Continue de onde você parou."
              : "Crie sua conta para votar e participar."}
          </p>
          {(error || message) && (
            <div
              role="status"
              className={`mt-4 rounded-xl border px-3 py-2.5 text-xs ${error ? "border-red-500/20 bg-red-500/10 text-red-300" : "border-emerald-500/20 bg-emerald-500/10 text-emerald-300"}`}
            >
              {error || message}
              {unconfirmedEmail && (
                <button
                  type="button"
                  disabled={submitting || captchaPending}
                  onClick={() => void resendConfirmation()}
                  className="mt-1.5 block font-bold text-current underline underline-offset-2 disabled:opacity-50"
                >
                  Reenviar link de confirmação
                </button>
              )}
            </div>
          )}
          {/* method="post": a native submit (before hydration, or by a password manager) must
              never put the credentials in the URL, history or server logs. */}
          <form method="post" onSubmit={submit} className="mt-5 space-y-3">
            <label className="relative block">
              <Mail className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-zinc-600" />
              <input
                type="email"
                name="email"
                aria-label="E-mail"
                autoComplete="username"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="Seu e-mail"
                className="h-12 w-full rounded-xl border border-white/10 bg-black/30 pl-10 pr-4 text-sm outline-none transition placeholder:text-zinc-600 focus:border-violet-500"
              />
            </label>
            <label className="relative block">
              <LockKeyhole className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-zinc-600" />
              <input
                type="password"
                name="password"
                aria-label="Senha"
                autoComplete={
                  mode === "signup" ? "new-password" : "current-password"
                }
                required
                minLength={mode === "signup" ? 12 : 1}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Sua senha"
                className="h-12 w-full rounded-xl border border-white/10 bg-black/30 pl-10 pr-4 text-sm outline-none transition placeholder:text-zinc-600 focus:border-violet-500"
              />
            </label>
            <Captcha onToken={setCaptchaToken} resetKey={captchaReset} />
            <button
              type="submit"
              disabled={!hydrated || submitting || captchaPending}
              className="h-12 w-full whitespace-nowrap rounded-xl bg-violet-600 px-4 text-sm font-extrabold transition hover:bg-violet-500 active:scale-[.98] disabled:opacity-50"
            >
              {submitting
                ? "Aguarde…"
                : mode === "login"
                  ? "Entrar"
                  : "Criar conta"}
            </button>
          </form>
          <Link
            className="mt-4 block text-sm text-violet-300"
            href="/recuperar-senha"
          >
            Esqueci minha senha
          </Link>
          {providers.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-3">
              {OAUTH_PROVIDERS.filter(({ id }) => providers.includes(id)).map(
                ({ id, label }) => (
                  <button
                    type="button"
                    key={id}
                    disabled={submitting}
                    className="rounded-lg border border-white/20 px-4 py-3"
                    onClick={async () => {
                      setSubmitting(true);
                      setError("");
                      const { error } = await supabase.auth.signInWithOAuth({
                        provider: id,
                        options: { redirectTo: callbackUrl() },
                      });
                      if (error) {
                        setError(
                          "Este login está indisponível. Use e-mail e senha.",
                        );
                        setSubmitting(false);
                      }
                    }}
                  >
                    {label}
                  </button>
                ),
              )}
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              setMode(mode === "login" ? "signup" : "login");
              setError("");
              setMessage("");
              setUnconfirmedEmail("");
            }}
            className="mt-4 w-full whitespace-nowrap py-2 text-xs font-bold text-violet-400 hover:text-violet-300"
          >
            {mode === "login" ? "Ainda não tenho conta" : "Já tenho uma conta"}
          </button>
        </div>
      </div>
    </main>
  );
}
