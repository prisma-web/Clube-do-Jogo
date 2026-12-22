import { GOOGLE_ACCOUNT_DELETION } from './account';
import { GOOGLE_SIGN_IN } from './auth';
import { EMAIL_CODE, EMAIL_CODE_SIGN_IN } from './email-code';
import { accountLabels } from './labels';

export const SUPPORT_EMAIL = 'suporte@prismasoft.net';
export const SUPPORT_PATH = '/suporte';
export const EMAIL_CODE_ANCHOR = 'codigo';
export const ACCOUNT_DELETION_ANCHOR = 'excluir-conta';

const DELETION_SUBJECT = 'Excluir minha conta';

export const supportLabels = {
  intro: 'Precisa de ajuda com o Clube do Jogo? Veja as respostas abaixo ou escreva para a gente.',
  email: 'E-mail do suporte',
  codeWarning: 'Nunca pedimos o seu código de entrada. Não envie o código para ninguém.',
  report: 'Relatar um problema',
  reportHint:
    'Abre um e-mail para você contar o que houve, já com informações técnicas como versão, aparelho e tema. Elas não têm seu nome nem seus clubes, e você pode apagá-las antes de enviar. Se nenhum e-mail abrir, escreva para o endereço acima.',
  requestDeletion: 'Pedir exclusão por e-mail',
  mailUnavailable: `Nenhum app de e-mail abriu. Escreva para ${SUPPORT_EMAIL}.`,
  signInHelp: 'Precisa de ajuda para entrar?',
  codeMissing: 'Não recebeu o código?',
  codeMissingNewTab: 'Não recebeu o código? Abre em outra aba',
} as const;

export interface SupportBlock {
  title?: string;
  text?: string;
  steps?: readonly string[];
}

export interface SupportSection {
  id: string;
  title: string;
  blocks: readonly SupportBlock[];
}

export const SUPPORT_SECTIONS: readonly SupportSection[] = [
  {
    id: EMAIL_CODE_ANCHOR,
    title: 'O código não chega',
    blocks: [
      {
        steps: [
          'Procure também no spam e na aba Promoções.',
          'Confira se você digitou o e-mail certo, o mesmo da sua conta.',
          `Espere ${EMAIL_CODE.resendSeconds} segundos e toque em "${EMAIL_CODE_SIGN_IN.resend}".`,
          `Use o código do e-mail mais recente. Ele vale por ${EMAIL_CODE.minutes} minutos e aceita até ${EMAIL_CODE.tries} tentativas.`,
        ],
      },
      { text: `O código é só para quem já tem conta. Para criar uma conta, use "${GOOGLE_SIGN_IN.button}".` },
    ],
  },
  {
    id: 'google',
    title: 'Não consigo entrar com o Google',
    blocks: [
      {
        text: 'Confira se você escolheu a mesma conta Google de antes. Cada e-mail é uma conta diferente no Clube do Jogo, e entrar com outro Google cria uma conta nova, sem os seus dados.',
      },
      {
        text: `Se o Google não abrir ou der erro no site, permita os cookies ou tente outro navegador. Você também pode tocar em "${EMAIL_CODE_SIGN_IN.open}" e usar o e-mail da sua conta.`,
      },
    ],
  },
  {
    id: 'trocar-email',
    title: 'Quero trocar o e-mail da conta',
    blocks: [
      {
        text: 'Ainda não dá para trocar o e-mail pelo app nem pelo site. Se você precisa trocar, escreva para o suporte a partir do e-mail atual da conta. Não entre com o e-mail novo, porque isso pode criar outra conta.',
      },
    ],
  },
  {
    id: ACCOUNT_DELETION_ANCHOR,
    title: 'Excluir a conta do Clube do Jogo',
    blocks: [
      {
        title: 'No app ou no site',
        steps: [
          'Entre na sua conta, no app ou em clubedojogo.prismasoft.net.',
          `Toque na sua foto de perfil e abra ${accountLabels.title}.`,
          `Entre em "${accountLabels.security}".`,
          `Toque em "${GOOGLE_ACCOUNT_DELETION.row}" e confirme. A exclusão é imediata e não dá para desfazer.`,
        ],
      },
      {
        text: 'Se você é dono de um clube com outros membros, passe a posse para outra pessoa antes. Um clube em que só você participa é arquivado.',
      },
      {
        title: 'Sem o app',
        text: `Você não precisa instalar o app: os mesmos passos funcionam no navegador. Se não consegue entrar, escreva para ${SUPPORT_EMAIL} a partir do e-mail da conta, com o assunto "${DELETION_SUBJECT}".`,
      },
      {
        text: 'Antes de excluir, confirmamos pelo e-mail da conta que o pedido é seu. Sem essa confirmação, não excluímos a conta. Se você não tem mais acesso a esse e-mail, conte isso na mensagem.',
      },
      {
        title: 'O que é apagado',
        text: 'Seu perfil, biblioteca, comentários, anotações e votos em votações abertas, além do acesso à conta em todos os aparelhos.',
      },
      {
        title: 'O que pode continuar guardado',
        text: 'Os jogos, encontros e compras que você registrou em um clube, o resultado das votações encerradas, com quem votou e quem terminou cada jogo, e o histórico de administração do clube. Alguns desses registros guardam o identificador interno da sua conta.',
      },
      {
        text: 'Seu nome ainda pode aparecer em mensagens de pessoas que mencionaram você e em avisos que outras pessoas já receberam.',
      },
      {
        text: 'Também ficam os arquivos das imagens que você enviou e, até serem limpas ou substituídas, as cópias usadas para desfazer mudanças na biblioteca e as cópias de segurança do banco de dados. Anotações salvas no seu aparelho podem continuar nele.',
      },
    ],
  },
];

export interface SupportDiagnostics {
  version: string;
  system: string;
  device: string | null;
  theme: string;
  language: string;
  timeZone: string;
  openedAt: string;
}

function mailto(subject: string, lines: readonly string[]): string {
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join('\r\n'))}`;
}

export function problemReportMailto(diagnostics?: SupportDiagnostics): string {
  const technical = diagnostics
    ? [
        '---',
        'Informações técnicas (apague o que não quiser enviar)',
        `Versão: ${diagnostics.version}`,
        `Sistema: ${diagnostics.system}`,
        ...(diagnostics.device ? [`Aparelho: ${diagnostics.device}`] : []),
        `Tema: ${diagnostics.theme}`,
        `Idioma: ${diagnostics.language}`,
        `Fuso horário: ${diagnostics.timeZone}`,
        `Hora do relato: ${diagnostics.openedAt}`,
      ]
    : [];
  return mailto('Problema no Clube do Jogo', ['O que aconteceu:', '', '', 'Em que tela e a que horas:', '', '', ...technical]);
}

export function deletionRequestMailto(): string {
  return mailto(DELETION_SUBJECT, ['Quero excluir a minha conta do Clube do Jogo.', 'Estou escrevendo do e-mail da conta.', '']);
}
