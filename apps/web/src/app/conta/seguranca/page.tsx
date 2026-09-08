"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
export default function Security() {
  const [password, setPassword] = useState("");
  const [nonce, setNonce] = useState("");
  const [needsReauthentication, setNeedsReauthentication] = useState(false);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [totp, setTotp] = useState<{ id: string; qr: string } | null>(null);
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
            () => db.auth.updateUser({ email }),
            "Confirme a alteração pelo e-mail enviado.",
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
            try {
              const { data, error } = await db.auth.mfa.enroll({
                factorType: "totp",
                friendlyName: "Clube do Jogo",
              });
              if (data) setTotp({ id: data.id, qr: data.totp.qr_code });
              if (error) setMessage("Não foi possível iniciar a configuração.");
              setRevision((v) => v + 1);
            } catch {
              setMessage("Não foi possível iniciar a configuração.");
            } finally {
              setBusy(false);
            }
          }}
        >
          Configurar autenticador
        </button>
        {totp && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void perform(
                () =>
                  db.auth.mfa.challengeAndVerify({ factorId: totp.id, code }),
                "Autenticador ativado.",
              );
            }}
          >
            <img
              alt="QR code para configurar o autenticador"
              src={totp.qr}
              width={200}
              height={200}
            />
            <label>
              Código de seis dígitos
              <input
                required
                pattern="[0-9]{6}"
                inputMode="numeric"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="m-2 rounded bg-white/5 p-2"
              />
            </label>
            <button disabled={busy}>Confirmar</button>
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
      <a href="/api/account/export" className="block text-violet-300">
        Exportar meus dados
      </a>
      <p role="status">{message}</p>
    </div>
  );
}
