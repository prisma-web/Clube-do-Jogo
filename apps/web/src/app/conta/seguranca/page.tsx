"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { getBrowserSiteUrl } from "@/lib/site-url";
import { ExportAccountDataButton } from "@/components/account-data-controls";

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
  return (
    <div className="mx-auto max-w-lg space-y-7">
      <h1 className="text-2xl font-bold">Segurança da conta</h1>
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
        className="space-y-3"
      >
        <label className="block">
          Nova senha
          <input
            required
            minLength={12}
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-2 block w-full rounded-lg bg-white/5 p-3"
          />
        </label>
        {needsReauthentication && (
          <div className="space-y-3">
            <button
              type="button"
              disabled={busy}
              className="rounded-lg border border-white/20 px-4 py-3"
              onClick={() =>
                void perform(
                  () => db.auth.reauthenticate(),
                  "Código enviado para o contato confirmado da conta.",
                )
              }
            >
              Enviar código de segurança
            </button>
            <label className="block">
              Código de segurança
              <input
                required
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6,10}"
                value={nonce}
                onChange={(event) => setNonce(event.target.value)}
                className="mt-2 block w-full rounded-lg bg-white/5 p-3"
              />
            </label>
          </div>
        )}
        <button disabled={busy} className="rounded-lg bg-violet-600 px-4 py-3">
          Alterar senha
        </button>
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
        className="space-y-3"
      >
        <label className="block">
          Novo e-mail
          <input
            required
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-2 block w-full rounded-lg bg-white/5 p-3"
          />
        </label>
        <button
          disabled={busy}
          className="rounded-lg border border-white/20 px-4 py-3"
        >
          Alterar e-mail
        </button>
      </form>
      <section className="space-y-3">
        <h2 className="font-bold">Verificação em duas etapas</h2>
        <p className="text-sm text-zinc-400">
          Recomendado para proprietários e administradores. Guarde uma cópia
          segura do autenticador: perder todos os fatores pode impedir o acesso.
        </p>
        {factors.map((factor) => (
          <div
            key={factor.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 p-3"
          >
            <span>
              {factor.friendly_name || "Autenticador"} ·{" "}
              {factor.status === "verified" ? "ativo" : "configuração pendente"}
            </span>
            <button
              disabled={busy}
              className="rounded-lg border border-white/20 px-3 py-2"
              onClick={() => {
                if (window.confirm("Remover este autenticador da sua conta?"))
                  void perform(
                    () => db.auth.mfa.unenroll({ factorId: factor.id }),
                    "Autenticador removido.",
                  );
              }}
            >
              Remover
            </button>
          </div>
        ))}
        <button
          disabled={busy || !!totp}
          className="rounded-lg border border-white/20 px-4 py-3"
          onClick={async () => {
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
          }}
        >
          {factors.some((factor) => factor.status === "verified")
            ? "Adicionar outro autenticador"
            : "Configurar autenticador"}
        </button>
        {totp && (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void perform(
                () =>
                  db.auth.mfa.challengeAndVerify({ factorId: totp.id, code }),
                "Autenticador ativado.",
              );
            }}
          >
            <p className="text-sm text-zinc-400">
              Escaneie o QR code com o aplicativo autenticador. No celular,
              toque em “Abrir no aplicativo autenticador” ou copie a chave.
            </p>
            <img
              alt="QR code para configurar o autenticador"
              src={totp.qr}
              width={200}
              height={200}
            />
            <a href={totp.uri} className="block text-violet-300">
              Abrir no aplicativo autenticador
            </a>
            <div className="text-sm">
              <span className="block text-zinc-400">Chave de configuração</span>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <code className="break-all rounded bg-white/5 px-2 py-1">
                  {totp.secret}
                </code>
                <button
                  type="button"
                  className="rounded-lg border border-white/20 px-3 py-1.5"
                  onClick={() =>
                    void navigator.clipboard
                      ?.writeText(totp.secret)
                      .then(() => setMessage("Chave copiada."))
                      .catch(() =>
                        setMessage("Copie a chave manualmente."),
                      )
                  }
                >
                  Copiar chave
                </button>
              </div>
            </div>
            <label className="block">
              Código de seis dígitos
              <input
                required
                pattern="[0-9]{6}"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="m-2 rounded bg-white/5 p-2"
              />
            </label>
            <div className="flex flex-wrap gap-3">
              <button
                disabled={busy}
                className="rounded-lg bg-violet-600 px-4 py-3"
              >
                Confirmar
              </button>
              <button
                type="button"
                disabled={busy}
                className="rounded-lg border border-white/20 px-4 py-3"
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
              </button>
            </div>
          </form>
        )}
      </section>
      <section className="space-y-3 border-t border-white/10 pt-6">
        <h2 className="text-xl font-bold">Sessões da conta</h2>
        <ul className="space-y-3">
          {sessions.map((session) => (
            <li key={session.id} className="rounded border border-white/10 p-3">
              <p className="break-words text-sm">
                {session.user_agent || "Dispositivo não informado"}{" "}
                {session.current ? "· esta sessão" : ""}
              </p>
              <p className="mt-1 text-xs text-zinc-400">
                Iniciada em{" "}
                {new Date(session.created_at).toLocaleString("pt-BR")}
              </p>
            </li>
          ))}
        </ul>
      </section>
      <button
        disabled={busy}
        className="rounded-lg border border-white/20 px-4 py-3"
        onClick={() =>
          void perform(
            () => db.auth.signOut({ scope: "others" }),
            "Outras sessões encerradas.",
          )
        }
      >
        Encerrar outras sessões
      </button>
      <ExportAccountDataButton
        label="Exportar meus dados"
        onMessage={setMessage}
      />
      <p role="status">{message}</p>
    </div>
  );
}
