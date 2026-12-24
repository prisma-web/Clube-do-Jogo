import { AUTH_MESSAGES, authErrorCode } from './auth';

export const EMAIL_CODE = { length: 8, minutes: 10, tries: 5, resendSeconds: 60 } as const;

const MAX_EMAIL_LENGTH = 254;

export function isEmailAddress(value: string): boolean {
  return value.length <= MAX_EMAIL_LENGTH && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function normalizeEmailCode(input: string): string {
  return input.replace(/\D/g, '').slice(0, EMAIL_CODE.length);
}

export function emailCodeMessage(code: string): { subject: string; text: string } {
  return {
    subject: `${code} é o seu código do Clube do Jogo`,
    text: `Seu código para entrar no Clube do Jogo é ${code}.\n\nEle vale por ${EMAIL_CODE.minutes} minutos e só funciona uma vez. Se você não pediu este código, ignore este e-mail.\n`,
  };
}

export const EMAIL_CODE_SIGN_IN = {
  open: 'Entrar com código por e-mail',
  emailTitle: 'Entrar com código',
  emailSubtitle: 'Digite o e-mail da sua conta e enviamos um código de oito dígitos.',
  emailHint: 'Só para quem já tem conta. Conta nova entra com o Google.',
  send: 'Enviar código',
  codeTitle: 'Digite o código',
  codeLabel: 'Código de oito dígitos',
  notSent: 'Nenhum código novo foi enviado. Se você já recebeu um, digite-o abaixo.',
  verify: 'Entrar',
  resend: 'Reenviar código',
  otherEmail: 'Usar outro e-mail',
  back: 'Voltar',
} as const;

export function emailCodeSentMessage(email: string): string {
  return `Se ${email} tiver uma conta, o código chega em instantes e vale por ${EMAIL_CODE.minutes} minutos. Confira também o spam.`;
}

function waitLabel(seconds: number): string {
  return seconds <= 90 ? `${seconds} s` : `${Math.ceil(seconds / 60)} min`;
}

export function emailCodeResendLabel(secondsLeft: number): string {
  return secondsLeft > 0 ? `${EMAIL_CODE_SIGN_IN.resend} em ${waitLabel(secondsLeft)}` : EMAIL_CODE_SIGN_IN.resend;
}

export function emailCodeLimitedMessage(secondsLeft: number): string {
  return `Muitos pedidos seguidos. Para pedir outro código, espere ${waitLabel(secondsLeft)}.`;
}

const PROBLEMS: ReadonlyMap<string, string> = new Map([
  ['invalid_code', 'Código incorreto ou vencido. Confira o último e-mail ou peça outro código.'],
  ['invalid_email', 'Confira o endereço de e-mail.'],
  ['account_deleted', 'Esta conta do Clube do Jogo foi excluída e não pode mais entrar.'],
  ['profile_unavailable', 'O código está certo, mas não conseguimos abrir sua conta agora. Peça outro código em alguns minutos.'],
  ['not_configured', 'O código por e-mail está indisponível agora. Entre com o Google.'],
  ['rate_limited', AUTH_MESSAGES.rateLimited],
  ['timeout', AUTH_MESSAGES.network],
]);

export function emailCodeProblem(error: unknown): string {
  const code = authErrorCode(error);
  if (!code) return AUTH_MESSAGES.network;
  return PROBLEMS.get(code) ?? 'Não foi possível entrar com o código agora. Tente de novo em alguns minutos.';
}
