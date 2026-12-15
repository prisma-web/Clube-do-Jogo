function acceptErrorMessage(message: string) {
  if (/email mismatch/i.test(message))
    return "Este convite foi enviado para outro e-mail. Entre com a conta convidada.";
  if (/membership blocked/i.test(message))
    return "Sua participação neste clube foi bloqueada por um administrador.";
  if (/member limit/i.test(message))
    return "O clube atingiu o limite de membros. Peça a um administrador para liberar uma vaga.";
  if (/expired|invalid invite/i.test(message))
    return "Este convite expirou ou foi revogado. Peça um novo link.";
  if (/unavailable club/i.test(message))
    return "Este clube não está mais disponível.";
  return "Não foi possível entrar. O convite pode ter expirado ou o clube atingiu o limite.";
}

export function inviteAcceptFailure(status: number, message: string): { status: number; error: string } {
  if (status === 401) return { status: 401, error: "Entre na sua conta." };
  if (status === 0 || status === 429 || status >= 500)
    return { status: 503, error: "Não foi possível entrar no clube agora. Tente de novo em instantes." };
  return { status: 409, error: acceptErrorMessage(message) };
}
