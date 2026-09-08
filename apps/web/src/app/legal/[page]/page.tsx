import { notFound } from "next/navigation";
const documents: Record<
  string,
  { title: string; sections: [string, string][] }
> = {
  privacidade: {
    title: "Privacidade",
    sections: [
      [
        "Seus dados",
        "A conta mantém perfil, biblioteca, favoritos, progresso e anotações. A participação em clubes mantém memberships, votos, comentários e registros administrativos. Usamos esses dados para oferecer as funções solicitadas.",
      ],
      [
        "Visibilidade",
        "Sua biblioteca é privada por padrão. Dados do clube são acessíveis a seus membros conforme as permissões. E-mail não faz parte do perfil público.",
      ],
      [
        "Armazenamento e segurança",
        "As anotações podem incluir conteúdo local no dispositivo. Não limpe os dados do navegador sem exportar o que deseja preservar. O serviço utiliza autenticação e controle de acesso por clube.",
      ],
      [
        "Controle da conta",
        "Você pode exportar seus dados nas configurações de segurança. Exclusão de conta e retenção de registros de compra precisam respeitar as obrigações aplicáveis.",
      ],
      [
        "Antes do lançamento",
        "Responsável pelo tratamento, canal LGPD, bases legais, prazos de retenção, operadores e política para menores precisam ser confirmados pelo responsável pelo produto.",
      ],
    ],
  },
  termos: {
    title: "Termos de uso",
    sections: [
      [
        "O serviço",
        "O Clube do Jogo permite organizar uma biblioteca pessoal e participar de grupos com ciclos, indicações e conversas. Dados de jogos podem conter lacunas e receber correções.",
      ],
      [
        "Sua conta",
        "Mantenha suas credenciais seguras e forneça dados corretos. Você é responsável pelo conteúdo que publica e deve possuir os direitos necessários.",
      ],
      [
        "Compras para clubes",
        "Temas são concedidos ao clube escolhido e permanecem nele se o comprador sair. Premium beneficia o clube pelo período adquirido. O retorno do checkout não confirma a concessão; a confirmação depende do pagamento processado.",
      ],
      [
        "Fim do premium",
        "O vencimento não apaga dados nem expulsa membros automaticamente. Limites de novas ações seguem os direitos vigentes do clube.",
      ],
      [
        "Antes do lançamento",
        "Preço do premium, períodos, tolerância, reembolso, disputas, identificação do fornecedor e canal de suporte aguardam aprovação. Nenhuma compra real é oferecida enquanto esses pontos não estiverem configurados.",
      ],
    ],
  },
  comunidade: {
    title: "Diretrizes da comunidade",
    sections: [
      [
        "Convivência",
        "Respeite os outros membros. Não publique ameaças, assédio, discriminação, dados privados de terceiros, spam ou conteúdo ilegal.",
      ],
      [
        "Conteúdo de jogos",
        "Avise sobre spoilers e respeite os acordos de seu clube. Não use sugestões de catálogo para enviar comandos, URLs arbitrárias ou conteúdo destinado a interferir no serviço.",
      ],
      [
        "Moderação",
        "Administradores podem remover conteúdo e membros dentro de seu clube. A propriedade do clube pode ser transferida pelo owner. Recursos de segurança não dependem de premium.",
      ],
      [
        "Relatos",
        "Use os controles de denúncia para registrar violações. O canal externo de suporte será informado após sua definição pelo responsável pelo produto.",
      ],
    ],
  },
};
export default async function Legal({
  params,
}: {
  params: Promise<{ page: string }>;
}) {
  const { page } = await params;
  const document = documents[page];
  if (!document) notFound();
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <p className="mb-5 rounded border border-amber-400/30 p-3 text-sm text-amber-200">
        Minuta de homologação. Identificação e condições finais pendentes; esta
        versão não está pronta para lançamento público.
      </p>
      <h1 className="text-3xl font-bold">{document.title}</h1>
      {document.sections.map(([title, body]) => (
        <section className="mt-8" key={title}>
          <h2 className="text-xl font-semibold">{title}</h2>
          <p className="mt-3 leading-relaxed text-zinc-400">{body}</p>
        </section>
      ))}
    </main>
  );
}
