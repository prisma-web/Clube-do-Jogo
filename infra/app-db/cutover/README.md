# Congelar o Supabase no corte do `N4b`

Passos manuais do corte, rodados à mão contra o Supabase. **Não são migrações**: o `install.sh` do Neon reaplica
`supabase/migrations/` e congelaria o destino também. Os quatro arquivos recusam um banco sem o papel
`supabase_admin`, como o Neon.

Rode como `postgres`, **só pela conexão direta** (`db.<ref>.supabase.co:5432`):

```sh
psql -X -f infra/app-db/cutover/<arquivo>.sql "$SUPABASE_DIRECT_URL"
```

O pooler, em qualquer modo, é recusado: ele devolve a conexão a outra pessoa, e a destes arquivos aceita escrita. A
recusa olha o host `*.pooler.supabase.com`, a porta 6543 e o usuário `postgres.<ref>`. A conexão direta é só IPv6 no
plano Free, então teste `psql "$SUPABASE_DIRECT_URL" -c 'select 1'` dias antes.

Código de saída diferente de 0 quer dizer que o passo não terminou. Todos os arquivos podem ser repetidos: leia o erro,
corrija e rode de novo o mesmo arquivo. `guard.sql` e `reload.sql` são partes dos outros, não rode sozinhos.

## O que congela

- **`REVOKE USAGE ON SCHEMA public`** de `PUBLIC`, `anon`, `authenticated` e `service_role`. É o que impede a API de ler
  e gravar, inclusive por RPC `SECURITY DEFINER` e pelo GraphQL (`graphql_public` só alcança tabelas de `public`). Fica
  no banco, então vale mesmo se o banco reiniciar. Quem tinha o acesso fica anotado em `cutover.public_usage`, para o
  `unfreeze.sql` devolver igual.
- **`default_transaction_read_only = on` no banco.** Para o Supabase Auth (cadastro e renovação de sessão respondem
  500; o cliente trata como falha temporária e mantém a sessão) e o SQL direto. Não para a API: o PostgREST abre cada
  escrita com `BEGIN ... READ WRITE`. Só vale para sessões novas, por isso o `freeze.sql` encerra as antigas.
- **`pgrst.db_pre_request = cutover.refuse_request` no papel `authenticator`.** É a mensagem: recusa toda requisição da
  API com `P0001` e o texto para a pessoa no `HINT`, que os apps mostram desde a v3.8.1.
- **`default_transaction_read_only = off` no papel `authenticator`.** O PostgREST só escuta o canal `pgrst` numa sessão
  que aceita escrita. Não abre nada: a API já ignorava o padrão do banco.

**A mensagem se perde quando o banco reinicia.** O PostgREST guarda o pre-request em memória e, se não consegue reler a
configuração na volta, segue sem ele. Nada é lido nem gravado, porque o `REVOKE` segura, mas os apps passam a receber
`permission denied for schema public`. Com muito tráfego ele também pode responder 503 por cerca de um minuto. Rode
`freeze.sql` de novo, nos dois estados: ele conserta o que faltar e, depois do `moved.sql`, mantém a mensagem nova.

A função fica no schema `cutover` porque a cópia compara só `public` e `private`. A cópia não compara permissões de
schema e lê como `postgres`, que é dono do banco, então o `REVOKE` não a afeta.

## `freeze.sql`

Recusa, sem mudar nada, se `authenticator` já tiver outro pre-request, se algum papel tiver o próprio
`default_transaction_read_only = off` ou se o PostgREST não estiver escutando (espera até 45 s). Depois grava tudo
numa transação, anota a hora do congelamento no comentário do schema `cutover`, encerra as sessões **abertas antes dessa
hora**, avisa o PostgREST e espera as transações da API que já tinham começado.

Sai com erro, já congelado, se:

- o PostgREST não releu a configuração em 15 s (contado em `pg_stat_statements`; sem essa extensão, só avisa). As sessões
  antigas já foram encerradas e o `REVOKE` já segura a API, então só a mensagem está em dúvida: se a repetição falhar do
  mesmo jeito, decida pela prova obrigatória e pelo `check.sql`;
- sobrou uma sessão mais antiga que o congelamento, que ainda poderia gravar. As de superusuário (Realtime, métricas e
  painel do Supabase) `postgres` não consegue encerrar: feche o painel e rode de novo. Se sobrarem só as do próprio
  Supabase, confira os nomes e aceite com `-v allow_superuser_sessions=yes`, aqui e no `check.sql`. A opção aceita
  qualquer superusuário, então rode `check.sql` dias antes e guarde a lista de `supabase_admin` (devem ser as do Realtime,
  `realtime_*`, e a das métricas, `postgres_exporter`). Na janela, aceite só se os nomes forem os mesmos.

**Nunca rode pela primeira vez com a cópia ou um `pg_dump` em andamento**: eles são encerrados. Comece os dois depois do
congelamento. Repetir o `freeze.sql` não os afeta, porque a hora anotada é a da primeira vez.

## Prova obrigatória

O código 0 não prova que a API está recusando com a mensagem certa. Depois do `freeze.sql` e do `moved.sql`:

```sh
curl -s "$SUPABASE_URL/rest/v1/games?select=id&limit=1" -H "apikey: $SUPABASE_ANON_KEY"
```

Tem que responder `clube_frozen` (ou `clube_moved`). `permission denied` quer dizer protegido, mas sem a mensagem: rode
`freeze.sql` de novo. Uma lista de jogos, mesmo vazia, quer dizer que **não** está congelado: pare.

Dias antes, confira também quais schemas a API expõe. O `REVOKE` cobre `public` e `graphql_public`:

```sh
curl -s "$SUPABASE_URL/rest/v1/games" -H "apikey: $SUPABASE_ANON_KEY" -H 'Accept-Profile: nenhum'
```

O `hint` lista os schemas. Se houver outro, tire-o da API no painel antes da janela.

## `check.sql`

Só lê. Mostra três resultados:

1. `state`: `open`, `frozen`, `moved` ou `incomplete`. É `incomplete` quando falta uma das partes, quando
   `roles_still_writing` tem um papel que ignora o padrão do banco, quando `api_roles_reaching_public` não está vazio ou
   quando `older_than_freeze` lista uma sessão anterior ao congelamento. `api_listening` diz se o PostgREST ouve os
   avisos.
2. Linhas inseridas, alteradas e apagadas por tabela em `public`, `private` e `auth`, com o total de cada schema. Guarde
   depois do `freeze.sql` e compare depois da cópia: têm que ser iguais. Se `server_started` ou `counters_reset`
   mudou entre as duas leituras, a comparação não vale.
3. As conexões abertas, com o início da sessão e da transação.

## `moved.sql`

Troca a mensagem para "O clube mudou de casa. Atualize o app". Recusa se alguma parte do congelamento faltar. Rode depois
do go/no-go e **antes de abrir o site novo**: enquanto ele não roda, o `unfreeze.sql` reabre o Supabase sem pedir
confirmação, e o Neon já pode estar recebendo escritas. A ordem do dia do corte está em `docs/deploy-runbook.md` no commit `ba777d00`, seção 11.

## `unfreeze.sql`

Desfaz tudo, devolve o acesso ao schema `public`, avisa o PostgREST, encerra as outras conexões (as abertas durante o
congelamento continuariam só de leitura; a cópia e o `pg_dump` caem junto) e apaga o schema `cutover`. Um pre-request que
não seja o nosso fica como está. O schema só sobraria, com erro, se alguém tivesse criado outro objeto nele.

Depois dele, repita a requisição da prova obrigatória até a API responder com a lista de jogos: ela pode levar alguns
segundos para se recuperar.

**Só use antes de o Neon receber escritas.** Depois disso, descongelar deixa dois bancos divergindo. Por isso ele recusa
depois do `moved.sql`, a menos que você passe `-v allow_after_move=yes`.

## Teste

`npm run test:cutover` (Docker e `psql`) sobe as imagens reais do Postgres, do GoTrue e do PostgREST do Supabase em
containers descartáveis, com o schema do app, e leva de 2 a 6 minutos, porque reinicia o banco e espera o PostgREST
voltar. `npm run test:parity` confere que a cópia para o Neon funciona a partir de uma origem congelada e que os
arquivos recusam o Neon. Nenhum dos dois roda no CI.
