import Link from "@/components/app-link";

export default function Home() {
  return (
    <main className="mx-auto max-w-5xl px-6 py-8 sm:py-12">
      <nav className="flex items-center justify-between">
        <strong>Clube do Jogo</strong>
        <Link
          href="/entrar"
          className="rounded-lg border border-white/20 px-4 py-2"
        >
          Entrar
        </Link>
      </nav>
      <section className="max-w-3xl py-20 sm:py-28">
        <p className="mb-5 text-sm font-semibold text-violet-300">
          Seu próximo jogo pode virar uma boa conversa.
        </p>
        <h1 className="text-4xl font-bold leading-tight sm:text-6xl">
          Escolham juntos.
          <br />
          Joguem no seu ritmo.
        </h1>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-zinc-400">
          Crie um clube com seus amigos, indiquem jogos e compartilhem cada
          descoberta. Organize também sua biblioteca pessoal, independente dos
          clubes.
        </p>
        <div className="mt-8 flex flex-wrap gap-4">
          <Link
            href="/clubes"
            className="rounded-xl bg-violet-600 px-6 py-3 font-bold"
          >
            Criar meu clube
          </Link>
          <Link
            href="/meus-jogos"
            className="rounded-xl border border-white/20 px-6 py-3"
          >
            Organizar meus jogos
          </Link>
        </div>
      </section>
      <section className="grid gap-8 border-t border-white/10 py-10 sm:grid-cols-3">
        <div>
          <h2 className="font-bold">Uma conta, vários clubes</h2>
          <p className="mt-3 text-zinc-400">
            Um espaço para cada grupo, com seus próprios membros, ciclos e
            conversas.
          </p>
        </div>
        <div>
          <h2 className="font-bold">Sua biblioteca é sua</h2>
          <p className="mt-3 text-zinc-400">
            Backlog, favoritos e anotações continuam com você ao trocar ou sair
            de um clube.
          </p>
        </div>
        <div>
          <h2 className="font-bold">Um presente para o grupo</h2>
          <p className="mt-3 text-zinc-400">
            Temas por R$ 3 para personalizar o clube. Premium e pagamentos serão
            liberados após o beta.
          </p>
        </div>
      </section>
      <footer className="flex flex-wrap gap-5 border-t border-white/10 py-6 text-sm text-zinc-400">
        <Link href="/legal/privacidade">Privacidade</Link>
        <Link href="/legal/termos">Termos</Link>
        <Link href="/legal/comunidade">Comunidade</Link>
        <span>Versão em preparação para beta</span>
      </footer>
    </main>
  );
}
