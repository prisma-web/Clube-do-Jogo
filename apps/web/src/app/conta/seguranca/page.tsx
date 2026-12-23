"use client";
import { useEffect, useState } from "react";
import {
  changeEmail,
  changePassword,
  endOtherSessions,
  listOwnSessions,
  sendReauthenticationCode,
  type AccountSession,
  type CredentialChange,
} from "@clube-do-jogo/data";
import {
  PASSWORD_MIN_LENGTH,
  removeFactorMessage,
  SECURITY_MESSAGES,
  securityArrivalMessage,
  sessionDeviceLabel,
  sessionStartedLabel,
  SESSIONS_SHOWN,
  showAllSessionsLabel,
} from "@clube-do-jogo/domain";
import { createClient } from "@/lib/supabase/browser";
import { getBrowserSiteUrl } from "@/lib/site-url";
import { Copy, MonitorSmartphone, ShieldCheck, ShieldPlus } from "lucide-react";
import { AccountDataControls } from "@/components/account-data-controls";
import { useAppPick } from "@/components/app-provider";
import { GoogleSecurity } from "@/components/google-security";
import { webCf } from "@/lib/cf-ports";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/ui/confirm";
import { Notice } from "@/components/ui/form";
import { ListRow, ListSection } from "@/components/ui/list";
import { Page, PageHeader } from "@/components/ui/page";
import { TextField } from "@/components/ui/text-field";
import { replaceUrlInPage } from "@/hooks/use-url-state";

const sessionDate = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short" });

function errorCode(error: unknown) {
  return error && typeof error === "object" && "code" in error
    ? String(error.code)
    : "";
}

function asResult(run: Promise<CredentialChange | void>): Promise<{ error: unknown }> {
  return run.then(
    (outcome) => ({ error: outcome === "reauthentication-needed" ? { code: "reauthentication_needed" } : null }),
    (error: unknown) => ({ error }),
  );
}

export default function Security() {
  const cf = webCf();
  return cf ? <GoogleSecurity cf={cf} /> : <PasswordSecurity />;
}

function PasswordSecurity() {
  const { isDemo } = useAppPick("isDemo");
  const [password, setPassword] = useState("");
  const [nonce, setNonce] = useState("");
  const [needsReauthentication, setNeedsReauthentication] = useState(false);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [totp, setTotp] = useState<{
    id: string;
    qr: string;
    secret: string;
    uri: string;
  } | null>(null);
  const [code, setCode] = useState("");
  const [factors, setFactors] = useState<
    { id: string; friendly_name?: string; status: string }[]
  >([]);
  const [revision, setRevision] = useState(0);
  const [factorsLoaded, setFactorsLoaded] = useState(false);
  const [sessionsLoaded, setSessionsLoaded] = useState(false);
  const [sessions, setSessions] = useState<AccountSession[]>([]);
  const db = createClient();
  const [removingFactor, setRemovingFactor] = useState<{ id: string; name: string } | null>(null);
  const [endingSessions, setEndingSessions] = useState(false);
  const [showAllSessions, setShowAllSessions] = useState(false);
  useEffect(() => {
    const search = new URLSearchParams(window.location.search);
    const arrival = securityArrivalMessage({ senha: search.get("senha"), email: search.get("email") });
    if (!arrival) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMessage(arrival);
    const url = new URL(window.location.href);
    url.searchParams.delete("senha");
    url.searchParams.delete("email");
    replaceUrlInPage(url.href);
  }, []);
  useEffect(() => {
    let active = true;
    void listOwnSessions(db).then(
      (list) => {
        if (!active) return;
        setSessions(list);
        setSessionsLoaded(true);
      },
      () => {
        if (active) setSessionsLoaded(true);
      },
    );
    return () => {
      active = false;
    };
  }, [db, revision]);
  useEffect(() => {
    let active = true;
    void db.auth.mfa
      .listFactors()
      .then(({ data, error }) => {
        if (active) {
          if (error)
            setMessage(SECURITY_MESSAGES.factorsFailed);
          else setFactors(data.all.filter((f) => f.factor_type === "totp"));
          setFactorsLoaded(true);
        }
      })
      .catch(() => {
        if (active) {
          setMessage(SECURITY_MESSAGES.factorsFailed);
          setFactorsLoaded(true);
        }
      });
    return () => {
      active = false;
    };
  }, [db, revision]);
  async function perform(
    action: () => Promise<{ error: unknown }>,
    success: string,
  ) {
    setBusy(true);
    try {
      const { error } = await action();
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "reauthentication_needed"
      ) {
        setNeedsReauthentication(true);
        setMessage(SECURITY_MESSAGES.reauthenticate);
        return;
      }
      if (!error) {
        setRevision((v) => v + 1);
        setTotp(null);
        setCode("");
      }
      setMessage(error ? SECURITY_MESSAGES.failed : success);
    } catch {
      setMessage(SECURITY_MESSAGES.later);
    } finally {
      setBusy(false);
    }
  }
  const startTotp = async () => {
            setBusy(true);
            setMessage("");
            try {
              const { data: listed, error: listError } =
                await db.auth.mfa.listFactors();
              if (listError) throw listError;
              for (const factor of listed.all)
                if (factor.factor_type === "totp" && factor.status !== "verified")
                  await db.auth.mfa.unenroll({ factorId: factor.id });
              const verifiedCount = listed.totp.length;
              const { data, error } = await db.auth.mfa.enroll({
                factorType: "totp",
                friendlyName: `Clube do Jogo ${verifiedCount + 1} · ${new Date().toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}`,
              });
              if (error) throw error;
              setTotp({
                id: data.id,
                qr: data.totp.qr_code,
                secret: data.totp.secret,
                uri: data.totp.uri,
              });
            } catch (error) {
              setMessage(
                errorCode(error) === "mfa_factor_name_conflict"
                  ? "Já existe uma configuração com esse nome. Remova o autenticador pendente acima e tente de novo."
                  : errorCode(error) === "too_many_enrolled_mfa_factors"
                    ? "Você atingiu o limite de autenticadores. Remova um para adicionar outro."
                    : "Não foi possível iniciar a configuração. Tente novamente.",
              );
            } finally {
              setRevision((v) => v + 1);
              setBusy(false);
            }
          };
  const hasVerifiedFactor = factors.some((factor) => factor.status === "verified");
  const shownSessions = showAllSessions ? sessions : sessions.slice(0, SESSIONS_SHOWN);
  return (
    <Page width="sm">
      <PageHeader back="/conta" backLabel="Ajustes" title="Conta e segurança" />
      <div role="status" aria-live="polite" className={message ? undefined : "hidden"}>
        {message && <Notice tone="info">{message}</Notice>}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void perform(async () => {
            const result = await asResult(changePassword(db, password, nonce || undefined));
            if (!result.error) {
              setPassword("");
              setNonce("");
              setNeedsReauthentication(false);
            }
            return result;
          }, SECURITY_MESSAGES.passwordChanged);
        }}
        className="card space-y-4 p-4"
      >
        <h2 className="text-headline text-label">Senha</h2>
        <TextField
          label="Nova senha"
          required
          minLength={PASSWORD_MIN_LENGTH}
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          hint={`Pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`}
        />
        {needsReauthentication && (
          <div className="space-y-3">
            <Button
              variant="gray"
              disabled={busy}
              onClick={() =>
                void perform(() => asResult(sendReauthenticationCode(db)), SECURITY_MESSAGES.codeSent)
              }
            >
              Enviar código de segurança
            </Button>
            <TextField
              label="Código de segurança"
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6,10}"
              value={nonce}
              onChange={(event) => setNonce(event.target.value)}
            />
          </div>
        )}
        <Button type="submit" disabled={busy}>
          Alterar senha
        </Button>
      </form>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void perform(
            () =>
              asResult(
                changeEmail(
                  db,
                  email,
                  `${getBrowserSiteUrl()}/auth/callback?next=${encodeURIComponent("/conta/seguranca")}`,
                ),
              ),
            SECURITY_MESSAGES.emailRequested,
          );
        }}
        className="card space-y-4 p-4"
      >
        <h2 className="text-headline text-label">E-mail</h2>
        <TextField
          label="Novo e-mail"
          required
          type="email"
          inputMode="email"
          autoCapitalize="none"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          hint="Você confirma a troca nos dois endereços."
        />
        <Button type="submit" variant="gray" disabled={busy}>
          Alterar e-mail
        </Button>
      </form>

      <ListSection
        title="Verificação em duas etapas"
        footer={SECURITY_MESSAGES.twoFactorFooter}
      >
        {factors.map((factor) => (
          <ListRow
            key={factor.id}
            leading={<ShieldCheck className="size-5" />}
            title={factor.friendly_name || "Autenticador"}
            subtitle={factor.status === "verified" ? "Ativo" : "Configuração pendente"}
            trailing={
              <Button
                variant="gray"
                size="sm"
                disabled={busy}
                onClick={() => setRemovingFactor({ id: factor.id, name: factor.friendly_name || "Autenticador" })}
              >
                Remover
              </Button>
            }
          />
        ))}
        <ListRow
          className={factorsLoaded ? undefined : "invisible"}
          leading={<ShieldPlus className="size-5 text-accent-text" />}
          title={
            <span className={busy || totp ? "text-label-3" : "text-accent-text"}>
              {hasVerifiedFactor ? "Adicionar outro autenticador" : "Configurar autenticador"}
            </span>
          }
          onClick={busy || totp || !factorsLoaded ? undefined : () => void startTotp()}
        />
      </ListSection>

      {totp && (
        <form
          className="card space-y-4 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void perform(() => db.auth.mfa.challengeAndVerify({ factorId: totp.id, code }), SECURITY_MESSAGES.totpActivated);
          }}
        >
          <h2 className="text-headline text-label">Novo autenticador</h2>
          <p className="text-subhead text-label-2">
            Escaneie o QR code com o aplicativo autenticador. No celular, toque em “Abrir no aplicativo
            autenticador” ou copie a chave.
          </p>
          <img
            alt="QR code para configurar o autenticador"
            src={totp.qr}
            width={200}
            height={200}
            className="mx-auto rounded-control bg-[#fff] p-2"
          />
          <a href={totp.uri} className="flex min-h-11 items-center justify-center text-body font-medium text-accent-text">
            Abrir no aplicativo autenticador
          </a>
          <div>
            <span className="mb-1.5 block px-1 text-footnote font-medium text-label-2">Chave de configuração</span>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 break-all rounded-control bg-fill-3 px-3 py-2.5 font-mono text-subhead text-label">
                {totp.secret}
              </code>
              <Button
                variant="gray"
                size="sm"
                onClick={() =>
                  void navigator.clipboard
                    ?.writeText(totp.secret)
                    .then(() => setMessage(SECURITY_MESSAGES.keyCopied))
                    .catch(() => setMessage(SECURITY_MESSAGES.keyCopyFailed))
                }
              >
                <Copy aria-hidden />
                Copiar
              </Button>
            </div>
          </div>
          <TextField
            label="Código de seis dígitos"
            required
            pattern="[0-9]{6}"
            inputMode="numeric"
            autoComplete="one-time-code"
            className="tabular tracking-[0.3em]"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <div className="grid grid-cols-2 gap-3">
            <Button
              variant="gray"
              disabled={busy}
              onClick={() => {
                const pending = totp.id;
                void perform(async () => {
                  const result = await db.auth.mfa.unenroll({
                    factorId: pending,
                  });
                  return result;
                }, SECURITY_MESSAGES.totpCancelled);
              }}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={busy}>
              Ativar
            </Button>
          </div>
        </form>
      )}

      <ListSection title="Sessões da conta">
        {!sessionsLoaded && (
          <ListRow className="invisible" leading={<MonitorSmartphone className="size-5" />} title="Sessão" subtitle="Iniciada" />
        )}
        {shownSessions.map((session) => (
          <ListRow
            key={session.id}
            leading={<MonitorSmartphone className="size-5" />}
            title={sessionDeviceLabel(session.user_agent)}
            subtitle={sessionStartedLabel(sessionDate.format(new Date(session.created_at)))}
            trailing={session.current ? <span className="text-subhead text-accent-text">Esta sessão</span> : undefined}
          />
        ))}
        {sessions.length > SESSIONS_SHOWN && (
          <ListRow
            title={
              <span className="text-accent-text">
                {showAllSessionsLabel(sessions.length, showAllSessions)}
              </span>
            }
            onClick={() => setShowAllSessions((value) => !value)}
          />
        )}
        <ListRow
          title={<span className="tone-negative tone-text">Encerrar outras sessões</span>}
          onClick={busy || isDemo ? undefined : () => setEndingSessions(true)}
        />
      </ListSection>

      <AccountDataControls />

      <Confirm
        open={Boolean(removingFactor)}
        onOpenChange={(open) => !open && setRemovingFactor(null)}
        title={SECURITY_MESSAGES.removeFactorTitle}
        message={removingFactor ? removeFactorMessage(removingFactor.name) : undefined}
        confirmLabel="Remover"
        destructive
        onConfirm={async () => {
          if (removingFactor)
            await perform(() => db.auth.mfa.unenroll({ factorId: removingFactor.id }), SECURITY_MESSAGES.totpRemoved);
        }}
      />
      <Confirm
        open={endingSessions}
        onOpenChange={setEndingSessions}
        title={SECURITY_MESSAGES.endSessionsTitle}
        message={SECURITY_MESSAGES.endSessionsMessage}
        confirmLabel="Encerrar"
        destructive
        onConfirm={() => perform(() => asResult(endOtherSessions(db)), SECURITY_MESSAGES.sessionsEnded)}
      />
    </Page>
  );
}
