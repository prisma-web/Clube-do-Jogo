import Link from "next/link";
import { ChevronDown, Library, Palette, UsersRound } from "lucide-react";
import { BrandMark } from "@/components/ui/auth-frame";
import { ButtonLink } from "@/components/ui/button";

const questions: [string, string][] = [
  [
    "Preciso entrar em um clube para organizar meus jogos?",
    "Não. Sua biblioteca pessoal funciona sozinha. Participar de clubes acrescenta ciclos, votações e conversas com cada grupo.",
  ],
  [
    "Meus amigos veem minhas anotações?",
    "Anotações são privadas. A biblioteca também começa privada; compartilhar seus jogos com colegas é uma preferência separada da conta.",
  ],
  [
    "O que acontece quando o premium termina?",
    "Ninguém é expulso automaticamente e os dados permanecem. Novas ações passam a respeitar os limites vigentes após a tolerância configurada. As condições comerciais finais serão publicadas antes de habilitar compras.",
  ],
  [
    "Um tema comprado depende de premium?",
    "Não. O tema é uma licença do clube e permanece mesmo se o comprador sair. Administradores escolhem o tema ativo, e cada membro pode preferir seu próprio visual.",
  ],
  [
    "Por que alguns jogos estão sem capa ou informações?",
    "O catálogo próprio cresce com pesquisa, revisão e cuidado com direitos de uso. Solicitamos apenas jogos de uma lista aprovada; a pesquisa pode aguardar o próximo período em que o gerador estiver online.",
  ],
];

const features = [
  {
    Icon: UsersRound,
    title: "Uma conta, vários clubes",
    body: "Um espaço para cada grupo, com seus próprios membros, ciclos e conversas.",
  },
  {
    Icon: Library,
    title: "Sua biblioteca é sua",
    body: "Backlog, favoritos e anotações continuam com você ao trocar ou sair de um clube.",
  },
  {
    Icon: Palette,
    title: "Um presente para o grupo",
    body: "Temas por R$ 3 para personalizar o clube. Premium e pagamentos serão liberados após o beta.",
  },
];

export default function Home() {
  return (
    <main className="relative isolate mx-auto min-h-dvh max-w-5xl overflow-x-clip px-5 pb-10 pt-[max(1rem,env(safe-area-inset-top))] sm:px-8">
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-0 -z-10 h-[34rem] w-[min(64rem,180vw)] -translate-x-1/2 -translate-y-1/3 rounded-full bg-[radial-gradient(closest-side,color-mix(in_srgb,var(--accent)_20%,transparent),transparent)]"
      />
      <nav aria-label="Clube do Jogo" className="flex h-14 items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2.5">
          <BrandMark className="size-8 rounded-[10px] shadow-none" />
          <strong className="font-display truncate text-headline">Clube do Jogo</strong>
        </span>
        <ButtonLink href="/entrar" variant="gray" size="sm" className="h-9 px-4">
          Entrar
        </ButtonLink>
      </nav>

      <section className="max-w-3xl pb-14 pt-14 sm:pb-20 sm:pt-24">
        <p className="text-subhead font-medium text-accent-text">
          Seu próximo jogo pode virar uma boa conversa.
        </p>
        <h1 className="font-display mt-3 text-[2.5rem] font-bold leading-[1.08] tracking-tight text-label sm:text-[4rem]">
          Escolham juntos.
          <br />
          Joguem no seu ritmo.
        </h1>
        <p className="mt-5 max-w-xl text-title3 font-normal text-label-2">
          Crie um clube com seus amigos, indiquem jogos e compartilhem cada descoberta. Organize também sua
          biblioteca pessoal, independente dos clubes.
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <ButtonLink href="/clubes" size="lg">
            Criar meu clube
          </ButtonLink>
          <ButtonLink href="/meus-jogos" variant="gray" size="lg">
            Organizar meus jogos
          </ButtonLink>
        </div>
      </section>

      <section aria-label="O que você encontra" className="grid gap-3 sm:grid-cols-3">
        {features.map(({ Icon, title, body }) => (
          <div key={title} className="card p-5">
            <span className="grid size-10 place-items-center rounded-full bg-accent-soft text-accent-text">
              <Icon aria-hidden className="size-5" />
            </span>
            <h2 className="mt-4 text-headline text-label">{title}</h2>
            <p className="mt-1 text-subhead text-label-2">{body}</p>
          </div>
        ))}
      </section>

      <section className="mx-auto max-w-2xl py-14 sm:py-20">
        <h2 className="font-display text-title1 text-label">Antes de criar seu clube</h2>
        <div className="card mt-5 divide-y divide-separator overflow-hidden">
          {questions.map(([question, answer]) => (
            <details key={question} className="group">
              <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 text-body text-label transition-colors hover:bg-fill-4 [&::-webkit-details-marker]:hidden">
                <span className="min-w-0 flex-1">{question}</span>
                <ChevronDown aria-hidden className="size-5 shrink-0 text-label-3 transition-transform duration-200 group-open:rotate-180" />
              </summary>
              <p className="px-4 pb-4 text-subhead text-label-2">{answer}</p>
            </details>
          ))}
        </div>
      </section>

      <footer className="flex flex-wrap items-center gap-x-5 gap-y-1 pt-5 text-footnote text-label-2 hairline-t">
        <Link className="inline-flex min-h-11 items-center hover:text-label" href="/legal/privacidade">
          Privacidade
        </Link>
        <Link className="inline-flex min-h-11 items-center hover:text-label" href="/legal/termos">
          Termos
        </Link>
        <Link className="inline-flex min-h-11 items-center hover:text-label" href="/legal/comunidade">
          Comunidade
        </Link>
        <span className="text-label-3 sm:ml-auto">Versão em preparação para beta</span>
      </footer>
    </main>
  );
}
