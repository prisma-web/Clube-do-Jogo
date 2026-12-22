import { SUPPORT_EMAIL } from './support';

export interface LegalDocument {
  title: string;
  sections: readonly (readonly [string, string])[];
}

export const LEGAL_DOCUMENTS = {
  privacidade: {
    title: 'Privacidade',
    sections: [
      [
        'Seus dados',
        'A conta mantém perfil, biblioteca, favoritos, progresso e anotações. A participação em clubes mantém memberships, votos, comentários e registros administrativos. Usamos esses dados para oferecer as funções solicitadas.',
      ],
      [
        'Visibilidade',
        'Sua biblioteca é privada por padrão. Seus jogos favoritos aparecem no seu perfil público, para qualquer pessoa, a menos que você os esconda. Dados do clube são acessíveis a seus membros conforme as permissões. E-mail não faz parte do perfil público.',
      ],
      [
        'Armazenamento e segurança',
        'As anotações podem incluir conteúdo local no dispositivo. Não limpe os dados do navegador sem exportar o que deseja preservar. O serviço utiliza autenticação e controle de acesso por clube.',
      ],
      [
        'Controle da conta',
        'Você pode exportar seus dados nas configurações de segurança. Exclusão de conta e retenção de registros de compra precisam respeitar as obrigações aplicáveis.',
      ],
      [
        'Antes do lançamento',
        'Responsável pelo tratamento, canal LGPD, bases legais, prazos de retenção, operadores e política para menores precisam ser confirmados pelo responsável pelo produto.',
      ],
    ],
  },
  termos: {
    title: 'Termos de uso',
    sections: [
      [
        'O serviço',
        'O Clube do Jogo permite organizar uma biblioteca pessoal e participar de grupos com ciclos, indicações e conversas. Dados de jogos podem conter lacunas e receber correções.',
      ],
      [
        'Sua conta',
        'Mantenha suas credenciais seguras e forneça dados corretos. Você é responsável pelo conteúdo que publica e deve possuir os direitos necessários.',
      ],
      [
        'Imagens dos jogos',
        `Capas, screenshots e logotipos de jogos pertencem aos seus estúdios e editoras e aparecem só para identificar cada jogo. Elas vêm de fontes públicas, como lojas digitais, a Wikipédia e a IGDB. Quem detém os direitos de uma imagem pode pedir a remoção ou a troca pelo e-mail ${SUPPORT_EMAIL}; a imagem sai do ar assim que o pedido for confirmado.`,
      ],
      [
        'Compras para clubes',
        'Temas são concedidos ao clube escolhido e permanecem nele se o comprador sair. Premium beneficia o clube pelo período adquirido. O retorno do checkout não confirma a concessão; a confirmação depende do pagamento processado.',
      ],
      [
        'Fim do premium',
        'O vencimento não apaga dados nem expulsa membros automaticamente. Limites de novas ações seguem os direitos vigentes do clube.',
      ],
      [
        'Antes do lançamento',
        'Preço do premium, períodos, tolerância, reembolso, disputas e identificação do fornecedor aguardam aprovação. Nenhuma compra real é oferecida enquanto esses pontos não estiverem configurados.',
      ],
    ],
  },
  comunidade: {
    title: 'Diretrizes da comunidade',
    sections: [
      [
        'Convivência',
        'Respeite os outros membros. Não publique ameaças, assédio, discriminação, dados privados de terceiros, spam ou conteúdo ilegal.',
      ],
      [
        'Conteúdo de jogos',
        'Avise sobre spoilers e respeite os acordos de seu clube. Não use sugestões de catálogo para enviar comandos, URLs arbitrárias ou conteúdo destinado a interferir no serviço.',
      ],
      [
        'Moderação',
        'Administradores podem remover conteúdo e membros dentro de seu clube. A propriedade do clube pode ser transferida pelo owner. Recursos de segurança não dependem de premium.',
      ],
      [
        'Relatos',
        `Use os controles de denúncia para registrar violações. Para falar com o suporte do Clube do Jogo, escreva para ${SUPPORT_EMAIL}.`,
      ],
    ],
  },
} as const satisfies Record<string, LegalDocument>;

export type LegalPage = keyof typeof LEGAL_DOCUMENTS;

export const LEGAL_PAGES = Object.keys(LEGAL_DOCUMENTS) as LegalPage[];

export const LEGAL_DRAFT_NOTICE = 'Minuta de homologação. Identificação e condições finais pendentes; esta versão não está pronta para lançamento público.';

export function isLegalPage(value: string | null | undefined): value is LegalPage {
  return Object.prototype.hasOwnProperty.call(LEGAL_DOCUMENTS, value ?? '');
}

export function legalDocument(page: string | null | undefined): LegalDocument | null {
  return isLegalPage(page) ? LEGAL_DOCUMENTS[page] : null;
}

export function otherLegalPages(page: string): { page: LegalPage; title: string }[] {
  return LEGAL_PAGES.filter((key) => key !== page).map((key) => ({ page: key, title: LEGAL_DOCUMENTS[key].title }));
}
