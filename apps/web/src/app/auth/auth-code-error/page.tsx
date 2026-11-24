"use client";
import { useSyncExternalStore } from "react";
import Link from "@/components/app-link";

type Action = { href: string; label: string };
type Problem = { title: string; detail: string; actions: Action[] };

const noopSubscribe = () => () => {};
const readLocation = () => window.location.search + window.location.hash;
const readServerLocation = () => "";

function describe(raw: string): Problem {
  // Supabase reports link errors in the query (our callback) or in the hash (its own redirects).
  const params = new URLSearchParams(raw.replace(/^\?/, "").replace("#", "&"));
  const reason = params.get("reason") || params.get("error_code") || "";
  const type = params.get("type");
  const login = { href: "/entrar", label: "Ir para o login" };
  const recovery = { href: "/recuperar-senha", label: "Pedir um novo link" };
  if (type === "recovery")
    return {
      title: "Este link de recuperação não vale mais",
      detail:
        "Links de recuperação valem uma única vez e por tempo limitado. Peça um novo link para criar sua senha.",
      actions: [recovery],
    };
  if (reason === "other_device")
    return {
      title: "Link aberto em outro navegador",
      detail:
        "Se era a confirmação do cadastro, seu e-mail já está confirmado: é só entrar. Se era a recuperação de senha, peça um novo link.",
      actions: [login, recovery],
    };
  if (type === "email_change")
    return {
      title: "Não foi possível confirmar o novo e-mail",
      detail:
        "O link expirou ou já foi usado. Entre na sua conta e peça a alteração de e-mail novamente.",
      actions: [login],
    };
  if (/expired|otp|invalid|not_found|already/i.test(reason))
    return {
      title: "Este link não vale mais",
      detail:
        "Ele já foi usado ou expirou. Se você já confirmou seu e-mail, é só entrar com seu e-mail e senha.",
      actions: [login, recovery],
    };
  return {
    title: "Não foi possível confirmar o acesso",
    detail:
      "O link pode ter expirado ou já ter sido usado. Entre com seu e-mail e senha ou solicite um novo link.",
    actions: [login, recovery],
  };
}

export default function AuthError() {
  const location = useSyncExternalStore(
    noopSubscribe,
    readLocation,
    readServerLocation,
  );
  const problem = describe(location);
  return (
    <main className="mx-auto max-w-lg p-8">
      <h1 className="text-2xl font-bold">{problem.title}</h1>
      <p className="my-4">{problem.detail}</p>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        {problem.actions.map((action) => (
          <Link key={action.href} href={action.href} className="text-accent-text">
            {action.label}
          </Link>
        ))}
      </div>
    </main>
  );
}
