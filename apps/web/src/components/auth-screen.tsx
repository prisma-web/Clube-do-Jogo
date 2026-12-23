"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useEmailCodeSignIn } from "@clube-do-jogo/client";
import { fetchEnabledOAuthProviders } from "@clube-do-jogo/data";
import {
  AUTH_MESSAGES,
  authLinkProblem,
  authMessage,
  cfGoogleStartUrl,
  confirmationSentMessage,
  EMAIL_CODE_SIGN_IN,
  GOOGLE_SIGN_IN,
  isUnconfirmedEmailError,
  OAUTH_PROVIDERS,
  PASSWORD_MIN_LENGTH,
  signupName,
  SUPPORT_PATH,
  supportLabels,
  type OAuthProvider,
} from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { createClient } from "@/lib/supabase/client";
import { getBrowserSiteUrl } from "@/lib/site-url";
import { webCf, type WebCfPorts } from "@/lib/cf-ports";
import { loginReturnPath } from "@/lib/redirects";
import { Captcha } from "./captcha";
import { EmailCodeSteps } from "./email-code-steps";
import { useHydrated } from "@/hooks/use-hydrated";
import { AuthFrame, BrandMark } from "./ui/auth-frame";
import { Button } from "./ui/button";
import { Segmented } from "./ui/segmented";
import { Notice } from "./ui/form";
import { TextField } from "./ui/text-field";

let enabledProvidersRequest: Promise<OAuthProvider[]> | undefined;
function loadEnabledProviders() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return Promise.resolve([]);
  enabledProvidersRequest ||= fetchEnabledOAuthProviders({ url, key }).catch(() => {
    enabledProvidersRequest = undefined;
    return [];
  });
  return enabledProvidersRequest;
}

export function AuthScreen({ loading = false }: { loading?: boolean }) {
  if (loading) {
    return (
      <main
        role="status"
        aria-label="Abrindo o Clube do Jogo"
        className="grid min-h-svh place-items-center bg-bg"
      >
        <BrandMark className="size-16 animate-pulse" />
      </main>
    );
  }
  const cf = webCf();
  return cf ? <GoogleAuthScreen cf={cf} /> : <PasswordAuthScreen />;
}

function LegalFooter() {
  return (
    <>
      <Link prefetch={false} scroll={false} className="hit inline-flex min-h-8 items-center px-4 text-footnote font-medium text-accent-text" href={SUPPORT_PATH}>
        {supportLabels.signInHelp}
      </Link>
      <p className="text-footnote text-label-3">
        Ao continuar você aceita os{" "}
        <Link prefetch={false} scroll={false} className="text-label-2 underline underline-offset-2" href="/legal/termos">
          Termos
        </Link>{" "}
        e a{" "}
        <Link prefetch={false} scroll={false} className="text-label-2 underline underline-offset-2" href="/legal/privacidade">
          Privacidade
        </Link>
        .
      </p>
    </>
  );
}

const noSubscription = () => () => {};
const readSearch = () => window.location.search;
const readServerSearch = () => "";

function GoogleAuthScreen({ cf }: { cf: WebCfPorts }) {
  const hydrated = useHydrated();
  const search = useSyncExternalStore(noSubscription, readSearch, readServerSearch);
  const [leaving, setLeaving] = useState(false);
  const emailCode = useEmailCodeSignIn(cf.auth, () => window.location.assign(loginReturnPath(window.location)));
  const params = new URLSearchParams(search);
  const reason = params.get("error") || params.get("reason");
  const problem = reason ? authLinkProblem({ reason, google: true }) : null;
  if (emailCode.step !== "closed") return <EmailCodeSteps flow={emailCode} />;
  return (
    <AuthFrame title="Clube do Jogo" subtitle={GOOGLE_SIGN_IN.subtitle} footer={<LegalFooter />}>
      {problem && (
        <Notice tone="error" title={problem.title} className="mb-5">
          {problem.detail}
        </Notice>
      )}
      <Button
        block
        size="lg"
        loading={leaving}
        disabled={!hydrated}
        onClick={() => {
          setLeaving(true);
          window.location.assign(cfGoogleStartUrl({ apiUrl: cf.backend.apiUrl, platform: "web", next: loginReturnPath(window.location) }));
        }}
      >
        {GOOGLE_SIGN_IN.button}
      </Button>
      {emailCode.available && (
        <Button variant="gray" block size="lg" className="mt-3" disabled={!hydrated || leaving} onClick={emailCode.open}>
          {EMAIL_CODE_SIGN_IN.open}
        </Button>
      )}
    </AuthFrame>
  );
}

function PasswordAuthScreen() {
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

  const captchaPending = Boolean(
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && !captchaToken,
  );

  function resetCaptcha() {
    setCaptchaToken("");
    setCaptchaReset((value) => value + 1);
  }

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
            data: { name: signupName(email) },
            emailRedirectTo: callbackUrl(),
          },
        });
        if (authError) throw authError;
        if (data.session) {
          window.location.assign(loginReturnPath(window.location));
          return;
        }
        if (data.user && data.user.identities?.length === 0) {
          setMode("login");
          setMessage(AUTH_MESSAGES.existingAccount);
          return;
        }
        setUnconfirmedEmail(email);
        setMessage(confirmationSentMessage(email));
      }
    } catch (authError) {
      if (isUnconfirmedEmailError(authError)) setUnconfirmedEmail(email);
      setError(authMessage(authError, AUTH_MESSAGES.signInFailed));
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
      setMessage(AUTH_MESSAGES.resent);
    } catch (resendError) {
      setError(authMessage(resendError, AUTH_MESSAGES.resendFailed));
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
      footer={<LegalFooter />}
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
              className="mt-1.5 block min-h-11 font-semibold text-accent-text disabled:opacity-70"
            >
              Reenviar link de confirmação
            </button>
          )}
        </Notice>
      )}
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
            placeholder={signup ? `Pelo menos ${PASSWORD_MIN_LENGTH} caracteres` : "Sua senha"}
            type="password"
            name="password"
            autoComplete={signup ? "new-password" : "current-password"}
            required
            minLength={signup ? PASSWORD_MIN_LENGTH : 1}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {!signup && (
            <div className="mt-1 flex justify-end">
              <Link scroll={false}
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
                    setError(AUTH_MESSAGES.oauthUnavailable);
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
