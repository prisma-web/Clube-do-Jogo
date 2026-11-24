import { ClubRedirect } from "../jogo-do-mes/club-redirect";

// Os cargos agora são por clube: a antiga tela global de acessos leva aos membros do clube atual.
export default function LegacyAdminRoute() {
  return <ClubRedirect to="membros" />;
}
