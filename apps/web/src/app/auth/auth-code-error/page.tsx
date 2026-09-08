import Link from "@/components/app-link";
export default function AuthError() {
  return (
    <main className="mx-auto max-w-lg p-8">
      <h1 className="text-2xl font-bold">
        Não foi possível confirmar o acesso
      </h1>
      <p className="my-4">
        O link pode ter expirado ou já ter sido usado. Solicite um novo link.
      </p>
      <Link href="/entrar" className="text-violet-300">
        Voltar para o login
      </Link>
    </main>
  );
}
