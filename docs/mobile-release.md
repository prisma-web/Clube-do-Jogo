# Releases do app

A tag `vX.Y.Z` dispara os workflows do Android e do iOS, que listam o que falta quando um segredo não existe. O histórico está
no Git, neste mesmo caminho, antes de 23/12/2026.

## Cortar uma versão

A versão é o `X.Y.Z` da tag, com minor e patch abaixo de 100. O `versionCode` do Android vale `X*10000 + Y*100 + Z`. Escreva a mensagem da tag em português, porque ela vira o texto de novidades mostrado no modal.

Os dois workflows leem a variable `EXPO_PUBLIC_MEDIA_UPLOADS`. Com `1`, o app envia avatar e foto do clube pelo site, que precisa
estar com os envios ligados (`mediaConfig()` em `apps/web/src/lib/media-config.ts`). Com outro valor ou sem ela, o release sai com
um aviso no run, o app não envia avatar e guarda a foto do clube no banco, como data URL.

```sh
git tag -a v1.2.0 -m "Votação mais rápida e correções no ranking."
git push origin v1.2.0
```

## Keystore do Android

`scripts/android-release-keystore.sh` cria ou reaproveita a keystore e grava os secrets. Guarde o arquivo, o alias e a senha no
cofre: sem eles cada membro precisa desinstalar e instalar de novo.

## Reenviar o iOS

Cada run sobe um build novo da mesma versão, com o próximo build number. Para reenviar, use "Re-run jobs" no run da tag, ou Actions → iOS release → Run workflow, escolhendo a tag em "Use workflow from". O workflow recusa um branch nesse campo. Marcar "Só validar" roda a mesma lane com `validate_only:true`: o App Store Connect confere o `.ipa` com `altool --validate-app` e nada é enviado. Um build que já subiu não precisa de reenvio para aparecer no TestFlight; espere o processamento terminar.

### Configuração única na Apple

Faça uma vez, com a conta do Apple Developer Program:

1. Em [developer.apple.com/account](https://developer.apple.com/account), em Membership details, copie o Team ID (10 caracteres). Ele vai na variable `APPLE_TEAM_ID`.
2. Confira que o Account Holder aceitou os contratos mais recentes em developer.apple.com e em App Store Connect → Business. Com um contrato pendente, o upload falha.
3. Em Certificates, Identifiers & Profiles → Identifiers → +, registre um App ID do tipo App, explícito, com o bundle ID igual à variable `EXPO_APPLICATION_ID` (`com.clubedojogo.mobile`). Marque as capabilities **Push Notifications** e **Associated Domains**, que o app declara (`aps-environment` do `expo-notifications` e `webcredentials:` para o preenchimento de senhas). Se a Apple disser que o identificador já está em uso, ele pertence a outra conta. Trocar o ID muda também o pacote do Android, então decida isso antes do primeiro release iOS.
4. Em [App Store Connect](https://appstoreconnect.apple.com) → Apps → + → New App, crie o app: plataforma iOS, nome Clube do Jogo, idioma principal Português (Brasil), o bundle ID do passo 3 e um SKU qualquer (por exemplo `clube-do-jogo`).
5. No app, em TestFlight → Internal Testing → +, crie o grupo interno e deixe marcada a distribuição automática ("Enable automatic distribution"). Adicione os testadores. Testador interno precisa ser usuário do time em Users and Access, com qualquer papel; convide lá primeiro quem ainda não for.
6. Em Users and Access → Integrations → App Store Connect API → Team Keys, gere uma chave com acesso **Admin** ou **App Manager**; ela precisa criar provisioning profiles. Baixe o `.p8` (a Apple só deixa baixar uma vez) e anote o Key ID e o Issuer ID mostrado no topo da página.

7. Crie o certificado Apple Distribution do CI. Gere a chave e o pedido sem sair do terminal, numa pasta só sua:

   ```sh
   umask 077
   openssl genrsa -out dist.key 2048
   openssl req -new -key dist.key -out dist.csr -subj "/CN=Clube do Jogo Distribution/C=BR"
   ```

   Em Certificates, Identifiers & Profiles → Certificates → +, escolha Apple Distribution, envie o `dist.csr` e baixe o `.cer`. O time aceita no máximo três certificados de distribuição; sem vaga, revogue um que nenhum outro lugar use. Revogar não tira do ar builds que já estão no TestFlight ou na App Store. Depois junte chave e certificado num `.p12` com senha. O `-legacy` gera um arquivo que o `security` do macOS importa.

   ```sh
   openssl rand -base64 24 > p12.pass
   openssl pkcs12 -export -legacy -inkey dist.key -in <(openssl x509 -inform DER -in distribution.cer) -out dist.p12 -passout file:p12.pass
   ```

### Secrets e variables do iOS

| Nome | Tipo | Valor |
| --- | --- | --- |
| `APP_STORE_CONNECT_API_KEY_ID` | secret | Key ID da chave |
| `APP_STORE_CONNECT_API_KEY_ISSUER_ID` | secret | Issuer ID |
| `APP_STORE_CONNECT_API_KEY_P8` | secret | Conteúdo do `.p8`, em PEM ou em base64 |
| `IOS_DISTRIBUTION_CERTIFICATE_P12` | secret | O `.p12` do certificado Apple Distribution, em base64 |
| `IOS_DISTRIBUTION_CERTIFICATE_PASSWORD` | secret | Senha do `.p12` |
| `APPLE_TEAM_ID` | variable | Team ID |

O workflow também lê `EXPO_APPLICATION_ID` e `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `EXPO_PUBLIC_API_BASE_URL` e `EXPO_PUBLIC_SITE_URL`. Sem qualquer um desses valores, ele falha no primeiro passo e lista o que falta. Para cadastrar sem deixar os valores no histórico do shell:

```sh
gh secret set APP_STORE_CONNECT_API_KEY_ID
gh secret set APP_STORE_CONNECT_API_KEY_ISSUER_ID
gh secret set APP_STORE_CONNECT_API_KEY_P8 < AuthKey_XXXXXXXXXX.p8
gh secret set IOS_DISTRIBUTION_CERTIFICATE_P12 < <(base64 < dist.p12)
gh secret set IOS_DISTRIBUTION_CERTIFICATE_PASSWORD < p12.pass
gh variable set APPLE_TEAM_ID --body XXXXXXXXXX
```

Guarde o `.p8`, o `.p12` e a senha num cofre e apague as cópias locais. Se a chave vazar, revogue-a no App Store Connect e cadastre outra. Se o certificado vazar ou vencer (vale um ano), revogue-o, crie outro pelo passo 7 e troque os dois secrets; o profile novo sai sozinho no próximo run.

## Push nos celulares

O app não usa build EAS, mas o push passa pelo serviço do Expo, que pede um projeto no expo.dev. O Worker
(`apps/cf-api`) manda cada push para `exp.host`, e o Expo entrega pelo FCM (Android) ou pelo APNs (iOS) com as
credenciais guardadas no projeto. O build só liga o push quando recebe `EXPO_PROJECT_ID`; sem ele, Conta → Notificações
mostra o push como indisponível.

Configuração única, nesta ordem:

1. No expo.dev, crie o projeto com o slug `clube-do-jogo` (o de `app.config.ts`) e copie o Project ID, um UUID que não
   é segredo.
2. No console do Firebase, crie um projeto e registre um app Android com o pacote de `EXPO_APPLICATION_ID`
   (`com.clubedojogo.mobile`). Para testar com o build local, registre também `com.clubedojogo.mobile.next`. Baixe o
   `google-services.json`, que vale para os dois pacotes.
3. Ainda no Firebase, em Configurações do projeto → Contas de serviço, gere uma chave privada JSON. Essa é a credencial
   FCM v1. Envie-a no expo.dev, em Credentials → Android → pacote → FCM V1 service account key, guarde-a no gerenciador
   de senhas e apague a cópia local.
4. No Apple Developer, em Keys → +, crie uma chave com Apple Push Notifications service (APNs) e baixe o `.p8`, que só
   pode ser baixado uma vez. Envie-o no expo.dev, em Credentials → iOS → bundle → Push Key, com o Key ID e o Team ID.
   O App ID já precisa ter a capability Push Notifications ([Configuração única na Apple](#configuração-única-na-apple)).
   Para testar com o build local num iPhone, o App ID `com.clubedojogo.mobile.next` também precisa da capability e da
   mesma chave no expo.dev.
5. No GitHub, crie a variable `EXPO_PROJECT_ID` com o UUID e o secret `GOOGLE_SERVICES_JSON_BASE64` com a saída de
   `base64 -w0 google-services.json`. Com `EXPO_PROJECT_ID` sem esse secret, a tag do Android falha antes do build.
6. No Worker, cadastre o mesmo UUID com `npx wrangler secret put EXPO_PROJECT_ID` (`docs/deploy-runbook.md`, "Worker `apps/cf-api`").
   Sem ele, o registro do celular recebe `503`.
