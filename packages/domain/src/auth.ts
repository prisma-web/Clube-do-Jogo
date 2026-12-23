export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export const AUTH_MESSAGES = {
  invalidCredentials: 'E-mail ou senha incorretos.',
  emailNotConfirmed: 'Confirme seu e-mail pelo link que enviamos antes de entrar.',
  emailTaken: 'Este e-mail já está cadastrado.',
  weakPassword: 'A senha precisa ser mais forte.',
  captcha: 'Confirme a verificação de segurança e tente novamente.',
  rateLimited: 'Muitas tentativas seguidas. Espere um minuto e tente de novo.',
  network: 'Não foi possível conectar. Tente novamente.',
  signInFailed: 'Não foi possível autenticar. Confira seus dados e tente novamente.',
  resendFailed: 'Não foi possível reenviar agora. Tente novamente em alguns minutos.',
  resent: 'Enviamos um novo link de confirmação para o seu e-mail.',
  existingAccount: 'Este e-mail já tem uma conta. Entre com sua senha ou use “Esqueci minha senha”.',
  oauthUnavailable: 'Este login está indisponível. Use e-mail e senha.',
  recoverySent: 'Se a conta existir, enviaremos um link de recuperação.',
  recoveryFailed: 'Não foi possível enviar agora. Tente novamente em alguns minutos.',
  signOutFailed: 'Não foi possível sair da conta.',
  signOutUnconfirmed: 'Você saiu neste aparelho, mas o servidor não confirmou o fim da sessão.',
} as const;

export const SESSION_RETRY = {
  title: 'Não foi possível abrir sua conta agora',
  message: 'Isso não encerra sua sessão. Confira sua internet e tente de novo.',
  action: 'Tentar de novo',
  signIn: 'Entrar de novo',
  waiting: 'Sua conta não respondeu. Confira sua internet e tente de novo.',
} as const;

export const SESSION_NOTICE_DELAY_MS = 3_000;

export function confirmationSentMessage(email: string): string {
  return `Enviamos um link de confirmação para ${email}. Abra-o neste ou em outro aparelho para ativar sua conta.`;
}

const BY_CODE = new Map<string, string>([
  ['invalid_credentials', AUTH_MESSAGES.invalidCredentials],
  ['email_not_confirmed', AUTH_MESSAGES.emailNotConfirmed],
  ['user_already_exists', AUTH_MESSAGES.emailTaken],
  ['email_exists', AUTH_MESSAGES.emailTaken],
  ['weak_password', AUTH_MESSAGES.weakPassword],
  ['captcha_failed', AUTH_MESSAGES.captcha],
  ['over_request_rate_limit', AUTH_MESSAGES.rateLimited],
  ['over_email_send_rate_limit', AUTH_MESSAGES.rateLimited],
  ['sign_out_unconfirmed', AUTH_MESSAGES.signOutUnconfirmed],
]);

const BY_PROSE: ReadonlyArray<readonly [RegExp, string]> = [
  [/invalid login|invalid credentials/i, AUTH_MESSAGES.invalidCredentials],
  [/email not confirmed|not confirmed/i, AUTH_MESSAGES.emailNotConfirmed],
  [/already registered|user already/i, AUTH_MESSAGES.emailTaken],
  [/captcha/i, AUTH_MESSAGES.captcha],
  [/rate limit|too many requests/i, AUTH_MESSAGES.rateLimited],
  [/network|failed to fetch|connect/i, AUTH_MESSAGES.network],
];

function errorField(error: unknown, name: string): string {
  if (!error || typeof error !== 'object' || !(name in error)) return '';
  const value = (error as Record<string, unknown>)[name];
  return typeof value === 'string' ? value : '';
}

export function authErrorCode(error: unknown): string {
  return errorField(error, 'code') || errorField(error, 'error_code');
}

export function authMessage(error: unknown, fallback: string): string {
  const mapped = BY_CODE.get(authErrorCode(error));
  if (mapped) return mapped;
  const message = errorField(error, 'message');
  if (/password/i.test(message) && /short|weak|length/i.test(message)) return AUTH_MESSAGES.weakPassword;
  for (const [pattern, sentence] of BY_PROSE) if (pattern.test(message)) return sentence;
  return fallback;
}

export function isUnconfirmedEmailError(error: unknown): boolean {
  return authErrorCode(error) === 'email_not_confirmed' || /not confirmed/i.test(errorField(error, 'message'));
}

export const OAUTH_PROVIDERS = [
  { id: 'google', label: 'Entrar com Google' },
  { id: 'discord', label: 'Entrar com Discord' },
] as const;

export type OAuthProvider = (typeof OAUTH_PROVIDERS)[number]['id'];

export function enabledOAuthProviders(settings: { external?: Record<string, boolean> } | null | undefined): OAuthProvider[] {
  return OAUTH_PROVIDERS.map(({ id }) => id).filter((id) => settings?.external?.[id] === true);
}


export function signupName(email: string): string {
  return email.split('@')[0] ?? '';
}

export function mfaVerifyMessage(error: unknown): string {
  const status = error && typeof error === 'object' && 'status' in error ? (error as { status?: unknown }).status : undefined;
  const code = authErrorCode(error);
  if (status === 429 || code === 'over_request_rate_limit') return 'Muitas tentativas. Aguarde um minuto e tente de novo.';
  if (code === 'mfa_verification_failed' || code === 'mfa_challenge_expired') return 'Código inválido ou expirado. Confira o aplicativo e tente novamente.';
  return 'Não foi possível verificar agora. Tente novamente.';
}

export const EMAIL_LINK_TYPES = ['signup', 'email', 'invite', 'magiclink', 'recovery', 'email_change'] as const;
export type EmailLinkType = (typeof EMAIL_LINK_TYPES)[number];

export function isEmailLinkType(value: string | null | undefined): value is EmailLinkType {
  return (EMAIL_LINK_TYPES as readonly string[]).includes(value ?? '');
}

export function authLinkDefaultTarget(type: string | null | undefined): string {
  return type === 'recovery' || type === 'email_change' ? '/conta/seguranca' : '/inicio';
}

export function authLinkFailureReason(code: string | null | undefined): string {
  return code === 'pkce_code_verifier_not_found' ? 'other_device' : code || 'invalid_link';
}

export interface AuthLinkAction {
  href: string;
  label: string;
}

export interface AuthLinkProblem {
  title: string;
  detail: string;
  actions: AuthLinkAction[];
}

export const GOOGLE_SIGN_IN = {
  subtitle: 'Entre com sua conta Google para votar, marcar encontros e guardar seu diário.',
  button: 'Continuar com Google',
  unavailable: 'Não foi possível abrir o login do Google. Tente novamente.',
  managed: 'O Clube do Jogo não guarda senha. A segurança do login fica na conta Google ou no e-mail que você usa para entrar.',
} as const;

const GOOGLE_PROBLEMS: Readonly<Record<string, Omit<AuthLinkProblem, 'actions'>>> = {
  account_deleted: {
    title: 'Esta conta foi excluída',
    detail: 'A conta do Clube do Jogo ligada a este Google foi excluída e não pode mais entrar. Use outra conta Google para começar de novo.',
  },
  profile_unavailable: {
    title: 'Não foi possível abrir sua conta agora',
    detail: 'O Google confirmou quem você é, mas não conseguimos carregar seu perfil. Tente de novo em alguns minutos.',
  },
  identity_conflict: {
    title: 'Este e-mail já tem outra conta',
    detail: 'O e-mail deste Google já está ligado a outra conta do Clube do Jogo. Entre com a conta Google que você usou antes.',
  },
  access_denied: {
    title: 'Login cancelado',
    detail: 'O Google não autorizou a entrada. Tente de novo quando quiser.',
  },
  invalid_state: {
    title: 'Este login expirou',
    detail: 'O pedido de login expirou, já foi usado ou foi aberto em outro navegador. Tente entrar de novo.',
  },
  exchange_failed: {
    title: 'Não foi possível entrar com o Google',
    detail: 'O login não foi concluído. Tente de novo pela tela de entrada.',
  },
};

const GOOGLE_REASON_ALIASES: Readonly<Record<string, string>> = {
  oauth_denied: 'access_denied',
  google_failed: 'exchange_failed',
  invalid_grant: 'exchange_failed',
  invalid_request: 'exchange_failed',
  invalid_response: 'exchange_failed',
  superseded: 'exchange_failed',
  missing_verifier: 'exchange_failed',
};

export function googleSignInFailureReason(code: string | null | undefined): string {
  const reason = code || '';
  if (Object.hasOwn(GOOGLE_PROBLEMS, reason)) return reason;
  return Object.hasOwn(GOOGLE_REASON_ALIASES, reason) ? GOOGLE_REASON_ALIASES[reason] : 'exchange_failed';
}

export function authLinkProblem(params: { reason?: string | null; type?: string | null; google?: boolean }): AuthLinkProblem {
  const reason = params.reason || '';
  const login = { href: '/entrar', label: 'Ir para o login' };
  if (params.google) return { ...GOOGLE_PROBLEMS[googleSignInFailureReason(reason)], actions: [login] };
  const recovery = { href: '/recuperar-senha', label: 'Pedir um novo link' };
  if (params.type === 'recovery')
    return {
      title: 'Este link de recuperação não vale mais',
      detail: 'Links de recuperação valem uma única vez e por tempo limitado. Peça um novo link para criar sua senha.',
      actions: [recovery],
    };
  if (reason === 'other_device')
    return {
      title: 'Link aberto em outro navegador',
      detail: 'Se era a confirmação do cadastro, seu e-mail já está confirmado: é só entrar. Se era a recuperação de senha, peça um novo link.',
      actions: [login, recovery],
    };
  if (params.type === 'email_change')
    return {
      title: 'Não foi possível confirmar o novo e-mail',
      detail: 'O link expirou ou já foi usado. Entre na sua conta e peça a alteração de e-mail novamente.',
      actions: [login],
    };
  if (/expired|otp|invalid|not_found|already/i.test(reason))
    return {
      title: 'Este link não vale mais',
      detail: 'Ele já foi usado ou expirou. Se você já confirmou seu e-mail, é só entrar com seu e-mail e senha.',
      actions: [login, recovery],
    };
  return {
    title: 'Não foi possível confirmar o acesso',
    detail: 'O link pode ter expirado ou já ter sido usado. Entre com seu e-mail e senha ou solicite um novo link.',
    actions: [login, recovery],
  };
}

export function securityArrivalMessage(params: { senha?: string | null; email?: string | null }): string {
  if (params.senha === 'nova') return 'Link confirmado. Crie sua nova senha abaixo.';
  if (params.email === 'confirmado') return 'E-mail alterado.';
  if (params.email === 'pendente') return 'Confirmação recebida. Para concluir a troca, abra também o link enviado ao outro endereço.';
  return '';
}

export function sessionDeviceLabel(userAgent: string | null | undefined): string {
  if (!userAgent) return 'Dispositivo não informado';
  const browser = /Edg\//.test(userAgent)
    ? 'Edge'
    : /OPR\//.test(userAgent)
      ? 'Opera'
      : /Firefox\//.test(userAgent)
        ? 'Firefox'
        : /Chrome\//.test(userAgent)
          ? 'Chrome'
          : /Safari\//.test(userAgent)
            ? 'Safari'
            : null;
  const system = /iPhone|iPad|iPod/.test(userAgent)
    ? 'iOS'
    : /Android/.test(userAgent)
      ? 'Android'
      : /Windows/.test(userAgent)
        ? 'Windows'
        : /Mac OS X/.test(userAgent)
          ? 'macOS'
          : /Linux/.test(userAgent)
            ? 'Linux'
            : null;
  if (browser && system) return `${browser} no ${system}`;
  return browser || system || userAgent.slice(0, 60);
}

export const SESSIONS_SHOWN = 4;

const PROBE_ORIGIN = 'https://clube.invalid';

export function safeNext(value: string | null | undefined, fallback = '/inicio'): string {
  if (
    !value ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    /[\\\u0000-\u001f\u007f]/.test(value)
  )
    return fallback;
  try {
    const url = new URL(value, PROBE_ORIGIN);
    if (url.origin !== PROBE_ORIGIN) return fallback;
    const path = url.pathname + url.search + url.hash;
    return path.startsWith('/') && !/^\/[/\\]/.test(path) ? path : fallback;
  } catch {
    return fallback;
  }
}

const AUTH_RETURN_ROUTES = new Set(['/auth/callback', '/auth/confirm']);

export function authRedirectTarget(value: string | null | undefined, siteUrl: string, fallback: string): string {
  if (!value) return fallback;
  let candidate = value;
  if (!value.startsWith('/')) {
    try {
      const url = new URL(value);
      if (url.origin !== new URL(siteUrl).origin) return fallback;
      candidate = url.pathname + url.search + url.hash;
    } catch {
      return fallback;
    }
  }
  const path = safeNext(candidate, fallback);
  const url = new URL(path, PROBE_ORIGIN);
  if (AUTH_RETURN_ROUTES.has(url.pathname))
    return safeNext(url.searchParams.get('next'), fallback);
  return url.pathname === '/' ? fallback : path;
}

export interface CloudflareBackend {
  apiUrl: string;
  dataApiUrl: string;
}

function backendUrl(value: string | null | undefined): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password || url.search || url.hash) return null;
    return url.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export function cloudflareBackend(apiUrl: string | null | undefined, dataApiUrl: string | null | undefined): CloudflareBackend | null {
  const api = backendUrl(apiUrl);
  const data = backendUrl(dataApiUrl);
  return api && data?.endsWith('/rest/v1') ? { apiUrl: api, dataApiUrl: data } : null;
}

const CODE_CHALLENGE = /^[A-Za-z0-9_-]{43}$/;

export type CfGoogleStart =
  | { apiUrl: string; platform: 'web'; next?: string | null }
  | { apiUrl: string; platform: 'mobile'; redirectUri: string; codeChallenge: string; next?: string | null };

export function cfGoogleStartUrl(start: CfGoogleStart): string {
  const url = new URL(`${start.apiUrl.replace(/\/+$/, '')}/v1/auth/google/start`);
  url.searchParams.set('platform', start.platform);
  if (start.next) url.searchParams.set('next', safeNext(start.next));
  if (start.platform === 'mobile') {
    if (!start.redirectUri) throw new Error('cfGoogleStartUrl: the app sign-in needs a redirect URI');
    if (!CODE_CHALLENGE.test(start.codeChallenge)) throw new Error('cfGoogleStartUrl: the code challenge must be a base64url SHA-256');
    url.searchParams.set('redirect_uri', start.redirectUri);
    url.searchParams.set('code_challenge', start.codeChallenge);
  }
  return url.toString();
}

export const WEB_SERVICE_KEY_ID_PREFIX = 'web-';

export function isWebServiceKeyId(kid: unknown): boolean {
  return typeof kid === 'string' && kid.startsWith(WEB_SERVICE_KEY_ID_PREFIX);
}
