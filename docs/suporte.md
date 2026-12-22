# Suporte: proposta de arquitetura

Status: proposta (tarefa da reunião dos sócios de 15/12/2026), com a fase inicial decidida: os chamados vão por
e-mail para `suporte@prismasoft.net`, e o processo formal fica para depois (seção 5). A etapa 1 da seção 5 está
implementada (página `/suporte` no site e no app, textos em `packages/domain/src/support.ts`); o resto é proposta.

Escopo: como um membro pede ajuda (chamado geral, relato de bug, problema de conta) e como os três sócios
recebem, tratam e respondem, com custo zero ou quase, sem acordar o Neon à toa.

## 1. O que já existe no código

| Tema | Onde | Estado |
| --- | --- | --- |
| Canal de contato | `packages/domain/src/legal.ts` | Não existe. Os textos legais citam um "canal de suporte" que "será informado após sua definição". Não há `mailto:`, página `/suporte` nem link de suporte em web ou app. |
| Feedback e relato de bug | — | Não existe formulário nem tabela. |
| Denúncia de conteúdo | `club_reports` (`supabase/migrations/20261124010000_multi_club_foundation.sql`), `packages/data/src/club-admin.ts` | Existe, mas é moderação dentro do clube (vai para o admin do clube), não suporte aos sócios. |
| Exclusão de conta (modo Cloudflare) | `POST /v1/auth/delete-account` em `apps/cf-api/src/auth/routes.ts`; `deleteCfAccount` em `packages/data/src/adapters/cf-account.ts`; UI em `apps/web/src/components/account-data-controls.tsx` (tela `/conta/seguranca`) e `apps/mobile/src/areas/account/security/DataControls.tsx` | Existe e é imediata: chama `delete_user_account_data` no Neon (`infra/neon-app/003_neon_profile_lifecycle.sql`), apaga identidade e sessões no D1 e para o push. Recusa dono de clube (precisa passar a posse antes). Exige estar logado. |
| Exclusão de conta (modo legado Supabase) | `requestAccountDeletion` → tabela `account_deletion_requests` | Fluxo antigo de "solicitar exclusão" revisada à mão. Só aparece quando o modo Cloudflare está desligado. |
| Exportar dados | `/api/account/export` (web) e `fetchAccountExport` (app) | Existe ("Baixar meus dados"). |
| Troca de e-mail | `changeEmail` em `packages/data/src/account.ts` | Só no modo legado (usa `supabase.auth.updateUser`). No modo Cloudflare a tela de segurança (`apps/web/src/components/google-security.tsx`) só encerra sessões: **não há troca de e-mail**. |
| Login por código | `apps/cf-api/src/auth/email-code.ts`, `packages/domain/src/email-code.ts`, D1 `auth_email_codes` | 8 dígitos, vale 10 min, 5 tentativas, reenvio após 60 s. Envio pela Resend (`apps/cf-api/src/auth/email.ts`, só envio, sem inbound). O D1 guarda só o hash do código. |
| Identidades | D1 `auth_identities` (`apps/cf-api/migrations/ops/0001_init.sql`) | `email_norm` único e `google_sub` opcional: uma pessoa = um e-mail; Google e código caem na mesma conta quando o e-mail é o mesmo. |
| Logs e erros | `wrangler.jsonc` com `observability.enabled`; `console.error` no Worker; logs de runtime da Vercel | Só logs da plataforma, com retenção curta no plano grátis. Sem Sentry ou similar. O app tem `ErrorBoundary` (`apps/mobile/src/shell/PageFrame.tsx`, `apps/mobile/src/app/_layout.tsx`), mas o erro não sai do aparelho. Não achei id de correlação de requisição no Worker. |
| Versão do app | `expo-application` (`nativeApplicationVersion`, `nativeBuildVersion`) e `Updates.updateId` em `apps/mobile/src/boot/query-storage.ts`; `expo-device` já instalado | Dá para montar o bloco técnico do relato sem dependência nova. |

Exigências das lojas, frente ao que existe:

- **Apple, exclusão dentro do app**: atendida (`DataControls.tsx`).
- **Apple, URL de suporte** no App Store Connect: falta. Precisa de uma página pública.
- **Google Play, exclusão pela web**: a exclusão existe em `/conta/seguranca`, mas exige login. O Play pede uma URL
  pública que explique como excluir a conta e permita pedir a exclusão sem o app. Falta essa página e um caminho
  para quem não consegue entrar.

Ponto de atenção: o repositório `prisma-web/Clube-do-Jogo` é **público**. Issues nele não podem conter dados de
membros (e-mail, nome, conteúdo de mensagem, ids que liguem a uma pessoa).

## 2. Opções

Em todas: uma página pública `/suporte` no site (e o mesmo conteúdo no app, em Ajustes) com perguntas frequentes,
o caminho de exclusão de conta e o canal de contato. Ela resolve a URL de suporte da Apple e a página de exclusão do
Google Play. O que muda entre as opções é o canal.

### Opção A: e-mail de suporte (Cloudflare Email Routing)

- `suporte@prismasoft.net` recebe e redireciona para uma caixa interna. O endereço já existe; o destino do
  redirecionamento não fica documentado no repositório. Se precisar de outro redirecionamento sem custo, o
  Cloudflare Email Routing (grátis, só entrada) serve.
- No app e no site, "Falar com o suporte" e "Relatar um problema" abrem um `mailto:` com assunto e corpo
  pré-preenchidos, incluindo o bloco técnico (ver seção 3).
- A resposta sai por e-mail. Para responder como `suporte@` e não pelo e-mail pessoal, usar o SMTP da Resend
  ("enviar como" no Gmail) com o domínio já verificado.
- Triagem: o sócio que pegar o caso responde a todos ("comigo"). Bug confirmado vira issue no GitHub, escrita pelo
  sócio, sem dados pessoais.

Prós: quase nada para construir (uma página e dois links); funciona para quem não consegue entrar; o membro já
conhece e-mail; custo zero.
Contras: sem fila nem status, dá para dois sócios responderem o mesmo caso; o e-mail do membro e o que ele escreve
ficam espalhados nas caixas pessoais dos sócios; o `mailto:` depende de um app de e-mail configurado no aparelho;
o membro pode apagar o bloco técnico.
Custo: zero. Email Routing exige que o DNS de `prismasoft.net` esteja na Cloudflare e mexe no MX do domínio (ou de
um subdomínio).

### Opção B: formulário próprio, guardado no D1, com aviso aos sócios

- Tela "Ajuda" no app e no site com três tipos: dúvida, bug, conta. O bloco técnico vai anexado (com prévia e
  opção de remover).
- `POST /v1/support` no `cf-api` grava em uma tabela nova `support_requests` no D1 `ops`. Logado, o `user_id` vem do
  token (o Worker valida o JWT sem ir ao Neon). Deslogado ("não consigo entrar"), pede o e-mail e passa por
  Turnstile e pelo rate limit que já existe (`edgeLimit`).
- Aviso aos sócios: um e-mail curto pela Resend ("novo pedido #123, tipo conta") sem o conteúdo, ou um resumo diário
  pelo cron que já roda no Worker.
- Os sócios leem e respondem em uma página interna (restrita aos três) ou, na primeira versão, por consulta ao D1 e
  resposta por e-mail.
- Resposta ao membro: e-mail pela Resend a partir de `suporte@`; depois, um "Meus pedidos" no app com status e
  push pelo `push_outbox` que já existe.
- Bug confirmado vira issue no GitHub criada à mão pelo sócio, só com o número do pedido e a descrição técnica.
  Não criar issue automática: o repositório é público.

Prós: fila única com status e responsável; dado pessoal fica só no D1, não nas caixas de e-mail; bloco técnico
estruturado e confiável; não acorda o Neon; igual no web e no app.
Contras: é o maior trabalho (tabela, rota, telas no web e no app, página interna ou script); exige versão nova do
app nas lojas; cada e-mail de aviso e de resposta disputa a cota da Resend com os códigos de login.
Custo: zero dentro dos planos grátis (D1, Workers, Resend). A cota da Resend no plano grátis é pequena (hoje
100/dia e 3.000/mês, conferir o plano atual); por isso o aviso aos sócios deve ser enxuto ou diário.

### Opção C: ferramenta pronta e grátis

Exemplos: Crisp (plano grátis com 2 operadores e widget de chat), Tawk.to (grátis, com anúncio da marca),
Chatwoot (grátis só hospedado por nós, o que já custa servidor), formulário do Tally ou do Google Forms.

Prós: caixa compartilhada, status e resposta prontos; zero código no servidor.
Contras: dado de membro em terceiro (exige constar na política de privacidade e no canal LGPD); SDK pesado ou
`WebView` no app, o que vai contra `docs/app-nativo.md`; limites de operadores (três sócios não cabem no Crisp
grátis); risco de o plano grátis mudar; aparência diferente do produto.
Custo: zero hoje, com risco de virar pago.

### Comparação

| | A. E-mail | B. Formulário + D1 | C. Ferramenta |
| --- | --- | --- | --- |
| Esforço | Baixo | Alto | Médio |
| Quem não consegue entrar | Sim | Sim (com Turnstile) | Sim |
| Fila, status, responsável | Não | Sim | Sim |
| Dado pessoal fora da nossa base | Caixas pessoais | Não | Terceiro |
| Bloco técnico confiável | Fraco (editável) | Forte | Médio |
| Precisa de versão nova do app | Só para o link | Sim | Sim |
| Custo | Zero | Zero (cota Resend) | Zero, com risco |

## 3. Dados técnicos no relato de bug sem expor dados pessoais

Incluir (o membro vê a prévia antes de enviar e pode desmarcar):

- Plataforma e versão do sistema (iOS 18.2, Android 15, navegador e versão).
- Modelo do aparelho (`expo-device` `modelName`) e se é APK, Play ou TestFlight.
- Versão e build do app (`nativeApplicationVersion`, `nativeBuildVersion`), `Updates.updateId` e canal; no site, o
  id do deploy da Vercel.
- Tema, idioma, fuso horário, tela ou rota atual (sem parâmetros de busca).
- Últimos 20 erros do cliente guardados só em memória (mensagem e pilha), passados por um filtro que troca e-mails,
  números de 8 dígitos, tokens (`eyJ…`, `Bearer …`) e URLs com query por `[removido]`.
- Hora do erro, para cruzar com os logs do Worker e da Vercel.

Não incluir: e-mail, nome, ids de clube, texto de anotações e mensagens, tokens, cookies, captura de tela automática.
Na opção B o `user_id` vem do token no servidor, nunca do formulário. Na opção A o bloco vai no corpo do e-mail e o
membro pode editá-lo.

Retenção sugerida: apagar o bloco técnico 90 dias depois do pedido fechado (cron do Worker na opção B).

## 4. Fluxo dos problemas de conta

Regra geral: o sócio **confirma quem é a pessoa pelo próprio e-mail da conta** antes de qualquer mudança. Pedido que
chega de outro e-mail não muda nada; a resposta vai para o e-mail da conta. Ninguém lê nem envia código de login à
mão (o D1 guarda só o hash). Tudo que altera dado real precisa de um segundo sócio de acordo, anotado no pedido.

### "O código não chega"

O membro faz sozinho (texto na página `/suporte` e na tela de entrada): conferir spam e Promoções, esperar 60 s e
reenviar, usar o código mais recente (vale 10 min, 5 tentativas), conferir se digitou o e-mail certo.

O sócio pode, só lendo:
- Ver no painel da Resend se o envio para aquele endereço saiu, voltou (bounce) ou caiu na lista de supressão.
- Ver se a cota diária ou mensal da Resend acabou.
- Ver se o endereço tem conta em `auth_identities` (D1), sem contar ao solicitante se tem ou não, para não vazar
  quem é membro.

Com cuidado: tirar o endereço da lista de supressão da Resend (só se o bounce já foi resolvido).

### "Não consigo entrar" (Google)

Causas comuns: entrou com outra conta Google (cria outra conta, porque a conta é por e-mail), navegador bloqueando
cookies, sessão revogada.

O sócio pode, só lendo: conferir em `auth_identities` qual e-mail e se há `google_sub` ligado, e orientar a entrar pelo
código no e-mail da conta, que sempre funciona.

Com cuidado (dois sócios): desligar ou trocar o `google_sub` de uma identidade, juntar duas contas criadas por engano.
Juntar contas mexe em dados no Neon e precisa de um procedimento escrito antes de ser feito a primeira vez.

### "Quero trocar meu e-mail"

Hoje não existe no modo Cloudflare. Até existir:
- O membro pede a partir do e-mail atual (ou logado, na opção B) e informa o novo.
- O sócio confirma o e-mail novo pedindo uma resposta a partir dele (opção A) ou com um código de verificação
  mandado a ele (opção B). Não pedir que a pessoa entre com código no e-mail novo: isso cria outra conta.
- A troca muda `auth_identities.email_norm` no D1 e, se for usuário Google, apaga o `google_sub` para a pessoa religar
  com a conta Google nova. Precisa de dois sócios e de checar que o novo e-mail não tem conta.

Recomendo tratar isso como funcionalidade (troca por código nos dois endereços, feita pelo próprio membro) e não como
procedimento manual recorrente.

### "Quero apagar minha conta"

- Logado: o próprio membro exclui em Ajustes > Conta e segurança, no app ou no site. Se for dono de clube, passa a
  posse antes. O sócio só orienta.
- Não consegue entrar mas tem acesso ao e-mail: orientar a entrar pelo código e excluir. Isso já prova a posse do
  e-mail.
- Não tem mais acesso ao e-mail: não excluir a pedido. Explicar que sem acesso ao e-mail não há como provar que a conta
  é dela; registrar o pedido e levar aos três sócios.
- Exclusão feita pelo sócio (rodar `delete_user_account_data` à mão) só com os dois cuidados acima, backup conforme
  `docs/deploy-runbook.md`, e nunca para dono de clube sem resolver a posse.

Pendência antiga: pode haver linhas em `account_deletion_requests` do modo legado esperando processamento. Vale uma
consulta de leitura (não feita aqui, por não mexer em produção).

## 5. Recomendação e decisão

Decisão do Matheus (21/12/2026): por enquanto os chamados vão por e-mail para `suporte@prismasoft.net`. O processo
formal (quem atende, triagem, fila) fica para depois. Prazo de resposta, provisório: sem prazo fixo, a resposta sai quando der, até o processo ser formalizado.

Fazer em duas etapas:

1. **Fase inicial, agora (antes de abrir ao público): opção A + página `/suporte`.** Página pública com perguntas frequentes,
   passo a passo de exclusão de conta e `suporte@prismasoft.net`; link em Ajustes no app e no site e na tela de
   entrada ("Não recebeu o código?"); `mailto:` com o bloco técnico. Resolve as exigências da Apple e do Google Play,
   cobre quem não consegue entrar e custa um PR pequeno. Atualizar os textos de `legal.ts` com o canal.
2. **Processo formal, depois. Se o volume pedir (mais de alguns pedidos por semana ou casos repetidos): opção B** para relato de bug e
   conta, mantendo o e-mail como porta de entrada para quem não entra. A troca de e-mail pelo próprio membro entra
   como funcionalidade separada.

Descarto a opção C: põe dado de membro em terceiro, pesa no app e o plano grátis não cabe os três sócios.

## 6. Perguntas para o Matheus

1. Respondida: o canal é `suporte@prismasoft.net`, que já recebe e redireciona para uma caixa interna.
2. Respondida: o redirecionamento já existe; o destino não fica no repositório.
3. Respondida, provisoriamente: quem responde fica para o processo formal; até lá não há prazo fixo e a resposta
   sai quando der. O prazo entra na página `/suporte` quando o processo for formalizado.
4. Qual plano da Resend estamos usando e quanto da cota os códigos de login já gastam?
5. Quem é o responsável pelo tratamento e qual o canal LGPD (`legal.ts` ainda tem isso em aberto)? Pode ser o mesmo
   `suporte@`?
6. A troca de e-mail entra como funcionalidade antes da abertura ao público, ou fica manual por enquanto?
7. Alguém já confere `account_deletion_requests` do modo legado? Posso fazer uma consulta só de leitura?
8. Bugs relatados por membros viram issue neste repositório público (sem dados pessoais) ou em um repositório privado
   de suporte?
