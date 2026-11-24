"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { getBrowserSiteUrl } from "@/lib/site-url";
import { Copy, Download, MonitorSmartphone, ShieldCheck, ShieldPlus } from "lucide-react";
import { useAccountExport } from "@/components/account-data-controls";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/ui/confirm";
import { Notice } from "@/components/ui/form";
import { ListRow, ListSection } from "@/components/ui/list";
import { Page, PageHeader } from "@/components/ui/page";
import { TextField } from "@/components/ui/text-field";

/** "Chrome no Android" a partir do user agent; o texto bruto fica só como último recurso. */
function deviceLabel(userAgent: string | null) {
  if (!userAgent) return "Dispositivo não informado";
  const browser =
    /Edg\//.test(userAgent) ? "Edge" : /OPR\//.test(userAgent) ? "Opera" : /Firefox\//.test(userAgent) ? "Firefox" : /Chrome\//.test(userAgent) ? "Chrome" : /Safari\//.test(userAgent) ? "Safari" : null;
  const system =
    /iPhone|iPad|iPod/.test(userAgent) ? "iOS" : /Android/.test(userAgent) ? "Android" : /Windows/.test(userAgent) ? "Windows" : /Mac OS X/.test(userAgent) ? "macOS" : /Linux/.test(userAgent) ? "Linux" : null;
  if (browser && system) return `${browser} no ${system}`;
  return browser || system || userAgent.slice(0, 60);
}

const sessionDate = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short" });

/** What the e-mail link that brought the member here did (set by /auth/confirm). */
function arrivalMessage(search: string) {
  const params = new URLSearchParams(search);
  if (params.get("senha") === "nova")
    return "Link confirmado. Crie sua nova senha abaixo.";
  if (params.get("email") === "confirmado") return "E-mail alterado.";
  if (params.get("email") === "pendente")
    return "Confirmação recebida. Para concluir a troca, abra também o link enviado ao outro endereço.";
  return "";
}

function errorCode(error: unknown) {
  return error && typeof error === "object" && "code" in error
    ? String(error.code)
    : "";
}

export default function Security() {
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
  const [sessions, setSessions] = useState<
    {
      id: string;
      created_at: string;
      user_agent: string | null;
      current: boolean;
    }[]
  >([]);
  const db = createClient();
  const [removingFactor, setRemovingFactor] = useState<{ id: string; name: string } | null>(null);
  const [endingSessions, setEndingSessions] = useState(false);
  const [showAllSessions, setShowAllSessions] = useState(false);
  const accountExport = useAccountExport(setMessage);
  useEffect(() => {
    const arrival = arrivalMessage(window.location.search);
    if (!arrival) return;
    // The query is only readable after mount; it is shown once and then removed from the URL.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMessage(arrival);
    const url = new URL(window.location.href);
    url.searchParams.delete("senha");
    url.searchParams.delete("email");
    window.history.replaceState(window.history.state, "", url);
  }, []);
  useEffect(() => {
    let active = true;
    void db.rpc("list_own_sessions").then(({ data, error }) => {
      if (active && !error) setSessions(data || []);
    });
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
            setMessage("Não foi possível consultar os autenticadores.");
          else setFactors(data.all.filter((f) => f.factor_type === "totp"));
        }
      })
      .catch(() => {
        if (active) setMessage("Não foi possível consultar os autenticadores.");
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
        setMessage(
          "Por segurança, solicite o código enviado ao seu e-mail e confirme a alteração.",
        );
        return;
      }
      if (!error) {
        setRevision((v) => v + 1);
        setTotp(null);
        setCode("");
      }
      setMessage(
        error
          ? "Não foi possível concluir. Confira os dados e tente novamente."
          : success,
      );
    } catch {
      setMessage("Tente novamente em alguns minutos.");
    } finally {
      setBusy(false);
    }
  }
  const startTotp = async () => {
            setBusy(true);
            setMessage("");
            try {
              // A setup abandoned before confirmation leaves an unverified factor behind; remove it
              // so the member can start over instead of hitting a name conflict.
              const { data: listed, error: listError } =
                await db.auth.mfa.listFactors();
              if (listError) throw listError;
              for (const factor of listed.all)
                if (factor.factor_type === "totp" && factor.status !== "verified")
                  await db.auth.mfa.unenroll({ factorId: factor.id });
              const verifiedCount = listed.totp.length;
              const { data, error } = await db.auth.mfa.enroll({
                factorType: "totp",
                // Names must be unique per account; a second device gets its own.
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
  const shownSessions = showAllSessions ? sessions : sessions.slice(0, 4);
  return (
    <Page width="sm">
      <PageHeader back="/conta" backLabel="Ajustes" title="Segurança" />
      {/* Fixo (não some sozinho): o resultado de trocar senha, e-mail ou autenticador precisa ser lido. */}
      <div role="status" aria-live="polite" className={message ? undefined : "hidden"}>
        {message && <Notice tone="info">{message}</Notice>}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void perform(async () => {
            const result = await db.auth.updateUser({
              password,
              ...(nonce ? { nonce } : {}),
            });
            if (!result.error) {
              setPassword("");
              setNonce("");
              setNeedsReauthentication(false);
            }
            return result;
          }, "Senha alterada.");
        }}
        className="card space-y-4 p-4"
      >
        <h2 className="text-headline text-label">Senha</h2>
        <TextField
          label="Nova senha"
          required
          minLength={12}
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          hint="Pelo menos 12 caracteres."
        />
        {needsReauthentication && (
          <div className="space-y-3">
            <Button
              variant="gray"
              disabled={busy}
              onClick={() =>
                void perform(() => db.auth.reauthenticate(), "Código enviado para o contato confirmado da conta.")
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
              db.auth.updateUser(
                { email },
                {
                  emailRedirectTo: `${getBrowserSiteUrl()}/auth/callback?next=${encodeURIComponent("/conta/seguranca")}`,
                },
              ),
            "Enviamos um link para o e-mail atual e outro para o novo. A troca vale depois que os dois forem confirmados.",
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
        footer="Recomendado para donos e administradores. Guarde uma cópia segura do autenticador: perder todos os fatores pode impedir o acesso."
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
          leading={<ShieldPlus className="size-5 text-accent-text" />}
          title={
            <span className={busy || totp ? "text-label-3" : "text-accent-text"}>
              {hasVerifiedFactor ? "Adicionar outro autenticador" : "Configurar autenticador"}
            </span>
          }
          onClick={busy || totp ? undefined : () => void startTotp()}
        />
      </ListSection>

      {totp && (
        <form
          className="card space-y-4 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void perform(() => db.auth.mfa.challengeAndVerify({ factorId: totp.id, code }), "Autenticador ativado.");
          }}
        >
          <h2 className="text-headline text-label">Novo autenticador</h2>
          <p className="text-subhead text-label-2">
            Escaneie o QR code com o aplicativo autenticador. No celular, toque em “Abrir no aplicativo
            autenticador” ou copie a chave.
          </p>
          {/* O QR precisa de fundo branco para ser lido em qualquer tema. */}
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
                    .then(() => setMessage("Chave copiada."))
                    .catch(() => setMessage("Copie a chave manualmente."))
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
                }, "Configuração cancelada.");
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

      {sessions.length > 0 && (
        <ListSection
          title="Sessões da conta"
          action={
            sessions.length > 4 && (
              <button
                type="button"
                className="hit text-footnote font-medium text-accent-text"
                onClick={() => setShowAllSessions((value) => !value)}
              >
                {showAllSessions ? "Mostrar menos" : `Ver todas (${sessions.length})`}
              </button>
            )
          }
        >
          {shownSessions.map((session) => (
            <ListRow
              key={session.id}
              leading={<MonitorSmartphone className="size-5" />}
              title={deviceLabel(session.user_agent)}
              subtitle={`Iniciada em ${sessionDate.format(new Date(session.created_at))}`}
              trailing={session.current ? <span className="text-subhead text-accent-text">Esta sessão</span> : undefined}
            />
          ))}
        </ListSection>
      )}

      <ListSection>
        <ListRow
          title={<span className="tone-negative tone-text">Encerrar outras sessões</span>}
          onClick={busy ? undefined : () => setEndingSessions(true)}
        />
        <ListRow
          leading={<Download className="size-5" />}
          title="Exportar meus dados"
          trailing={accountExport.busy ? <span className="text-subhead">Preparando…</span> : undefined}
          onClick={() => void accountExport.run()}
        />
      </ListSection>

      <Confirm
        open={Boolean(removingFactor)}
        onOpenChange={(open) => !open && setRemovingFactor(null)}
        title="Remover este autenticador?"
        message={removingFactor ? `${removingFactor.name} deixa de proteger sua conta.` : undefined}
        confirmLabel="Remover"
        destructive
        onConfirm={async () => {
          if (removingFactor)
            await perform(() => db.auth.mfa.unenroll({ factorId: removingFactor.id }), "Autenticador removido.");
        }}
      />
      <Confirm
        open={endingSessions}
        onOpenChange={setEndingSessions}
        title="Encerrar as outras sessões?"
        message="Os outros aparelhos precisarão entrar de novo. Esta sessão continua."
        confirmLabel="Encerrar"
        destructive
        onConfirm={() => perform(() => db.auth.signOut({ scope: "others" }), "Outras sessões encerradas.")}
      />
    </Page>
  );
}
