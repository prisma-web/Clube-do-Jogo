export const ACCOUNT_MESSAGES = {
  preferencesSaveFailed: 'Não foi possível salvar a preferência.',
  preferencesLoadFailed: 'Não foi possível carregar suas preferências',
  unblockFailed: 'Não foi possível desbloquear.',
  memberFallback: 'Membro',
  exportFailed: 'Não foi possível exportar seus dados. Tente novamente.',
  exportOffline: 'Não foi possível conectar. Confira sua internet e tente novamente.',
  exportDone: 'Exportação baixada',
  deletionTitle: 'Solicitar a exclusão da sua conta?',
  deletionMessage: 'O pedido será revisado antes de qualquer dado ser apagado.',
  deletionFooter:
    'A solicitação é registrada para processamento. Antes da exclusão, a propriedade dos seus clubes e os registros de compras precisam ser tratados. Nada é apagado imediatamente.',
  deletionAlready: 'Sua solicitação já está registrada',
  deletionFailed: 'Não foi possível registrar a solicitação.',
  deletionDone: 'Solicitação registrada. O processamento requer a revisão das obrigações de retenção.',
  consoleSaveFailed: 'Não foi possível salvar o console.',
  consolesEmpty: 'Nenhum console com esse nome.',
} as const;

export const GOOGLE_ACCOUNT_DELETION = {
  row: 'Excluir conta',
  title: 'Excluir sua conta?',
  message: 'Seu perfil, biblioteca, votos e anotações são apagados agora. Não dá para desfazer.',
  confirm: 'Excluir',
  footer: 'A exclusão é imediata. Se você é dono de um clube, passe a posse para outra pessoa antes.',
  owner: 'Passe a posse dos seus clubes para outra pessoa antes de excluir a conta.',
  failed: 'Não foi possível excluir a conta agora. Tente novamente.',
  done: 'Conta excluída.',
} as const;

export function accountDeletionRefusal(status: number, body: unknown): string {
  const message = body && typeof body === 'object' && 'message' in body ? String((body as { message: unknown }).message) : '';
  return status === 400 && /ownership|owner/i.test(message) ? GOOGLE_ACCOUNT_DELETION.owner : GOOGLE_ACCOUNT_DELETION.failed;
}

export function unblockedMessage(name: string | null | undefined): string {
  return `${name || ACCOUNT_MESSAGES.memberFallback} desbloqueado`;
}

export const SECURITY_MESSAGES = {
  reauthenticate: 'Por segurança, solicite o código enviado ao seu e-mail e confirme a alteração.',
  failed: 'Não foi possível concluir. Confira os dados e tente novamente.',
  later: 'Tente novamente em alguns minutos.',
  factorsFailed: 'Não foi possível consultar os autenticadores.',
  passwordChanged: 'Senha alterada.',
  codeSent: 'Código enviado para o contato confirmado da conta.',
  emailRequested: 'Enviamos um link para o e-mail atual e outro para o novo. A troca vale depois que os dois forem confirmados.',
  totpActivated: 'Autenticador ativado.',
  totpCancelled: 'Configuração cancelada.',
  totpRemoved: 'Autenticador removido.',
  sessionsEnded: 'Outras sessões encerradas.',
  keyCopied: 'Chave copiada.',
  keyCopyFailed: 'Copie a chave manualmente.',
  twoFactorFooter:
    'Recomendado para donos e administradores. Guarde uma cópia segura do autenticador: perder todos os fatores pode impedir o acesso.',
  endSessionsTitle: 'Encerrar as outras sessões?',
  endSessionsMessage: 'Os outros aparelhos precisarão entrar de novo. Esta sessão continua.',
  removeFactorTitle: 'Remover este autenticador?',
  sessionsFailed: 'Não foi possível encerrar as outras sessões. Tente novamente.',
} as const;

export function removeFactorMessage(name: string): string {
  return `${name} deixa de proteger sua conta.`;
}

export function sessionStartedLabel(formatted: string): string {
  return `Iniciada em ${formatted}`;
}

export function showAllSessionsLabel(count: number, expanded: boolean): string {
  return expanded ? 'Mostrar menos' : `Ver todas (${count})`;
}

export const PASSWORD_MIN_LENGTH = 12;
