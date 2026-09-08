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
      <section className="space-y-5 border-t border-white/10 py-10">
        <h2 className="text-2xl font-bold">Antes de criar seu clube</h2>
        <div className="space-y-3">
          <details className="rounded-xl border border-white/10 p-4">
            <summary className="cursor-pointer font-semibold">
              Preciso entrar em um clube para organizar meus jogos?
            </summary>
            <p className="mt-3 text-zinc-400">
              Não. Sua biblioteca pessoal funciona sozinha. Participar de clubes
              acrescenta ciclos, votações e conversas com cada grupo.
            </p>
          </details>
          <details className="rounded-xl border border-white/10 p-4">
            <summary className="cursor-pointer font-semibold">
              Meus amigos veem minhas anotações?
            </summary>
            <p className="mt-3 text-zinc-400">
              Anotações são privadas. A biblioteca também começa privada;
              compartilhar seus jogos com colegas é uma preferência separada da
              conta.
            </p>
          </details>
          <details className="rounded-xl border border-white/10 p-4">
            <summary className="cursor-pointer font-semibold">
              O que acontece quando o premium termina?
            </summary>
            <p className="mt-3 text-zinc-400">
              Ninguém é expulso automaticamente e os dados permanecem. Novas
              ações passam a respeitar os limites vigentes após a tolerância
              configurada. As condições comerciais finais serão publicadas antes
              de habilitar compras.
            </p>
          </details>
          <details className="rounded-xl border border-white/10 p-4">
            <summary className="cursor-pointer font-semibold">
              Um tema comprado depende de premium?
            </summary>
            <p className="mt-3 text-zinc-400">
              Não. O tema é uma licença do clube e permanece mesmo se o
              comprador sair. Administradores escolhem o tema ativo, e cada
              membro pode preferir seu próprio visual.
            </p>
          </details>
          <details className="rounded-xl border border-white/10 p-4">
            <summary className="cursor-pointer font-semibold">
              Por que alguns jogos estão sem capa ou informações?
            </summary>
            <p className="mt-3 text-zinc-400">
              O catálogo próprio cresce com pesquisa, revisão e cuidado com
              direitos de uso. Solicitamos apenas jogos de uma lista aprovada; a
              pesquisa pode aguardar o próximo período em que o gerador estiver
              online.
            </p>
          </details>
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
