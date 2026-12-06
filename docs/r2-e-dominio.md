# Cloudflare R2 e domínio próprio

Decisão de 24/11/2026: o banco do app e o CGDB ficam no mesmo projeto Supabase, todas as imagens vão
para o Cloudflare R2 e o site roda na Vercel com um subdomínio da Prismasoft. Este documento separa o
que só o dono das contas pode fazer (marcado **[Paulo]**) do que a equipe faz antes e depois
(**[equipe]**). Os passos de deploy em si continuam em [deploy-runbook.md](deploy-runbook.md).

Nomes usados abaixo (`<domínio>` = `prismasoft.net`; o DNS estava na GoDaddy, sem e-mail nem DNSSEC, e o site da Prismasoft roda na Vercel):

| Uso | Endereço sugerido |
|---|---|
| App (Vercel) | `clubedojogo.<domínio>` |
| Imagens (R2) | `clubedojogo-img.<domínio>` |

Os dois ficam **um nível abaixo** do domínio de propósito: o certificado gratuito da Cloudflare cobre
`*.<domínio>`, mas não `img.clubedojogo.<domínio>` (isso exigiria um certificado avançado, pago).

## Visão geral

1. [Paulo] Conta Cloudflare e domínio na Cloudflare.
2. [Paulo] R2: assinatura, bucket, domínio das imagens e chave de acesso.
3. [Paulo] Subdomínio do app na Vercel.
4. [equipe] Configuração, publicação das imagens e virada.

## 0. Antes de começar [equipe]

- [x] Código pronto para R2 (variáveis `MEDIA_*`), testado contra o armazenamento S3 do Supabase local.
- [x] Script que publica as imagens do CGDB por hash (idempotente, com simulação).
- [x] Script que copia as fotos de perfil atuais (hoje são links externos) para o R2, com simulação.

## 1. Conta Cloudflare e domínio [Paulo]

1. Crie a conta em <https://dash.cloudflare.com/sign-up> com o e-mail da Prismasoft. Ative a
   verificação em duas etapas (My Profile → Authentication).
2. **Add a domain** → digite `<domínio>` → plano **Free**.
3. A Cloudflare copia os registros DNS atuais. **Antes de seguir, compare com o painel de onde o
   domínio está hoje**, um por um. Os mais importantes são os de e-mail: `MX`, e os `TXT` de SPF,
   DKIM e DMARC. Se algum faltar, o e-mail da Prismasoft para de chegar.
   - Registros de e-mail e de verificação ficam como **DNS only** (nuvem cinza).
4. Se o domínio tiver DNSSEC ligado no registrador, desligue lá antes de trocar os nameservers
   (pode religar depois pela Cloudflare).
5. No registrador (onde o domínio foi comprado, por exemplo Registro.br), troque os **nameservers**
   pelos dois que a Cloudflare mostrar. A troca leva de minutos a algumas horas; a Cloudflare avisa por
   e-mail quando o domínio fica **Active**.

Por que mover o DNS: o R2 só aceita domínio próprio para imagens quando o domínio está na mesma conta
Cloudflare. O endereço gratuito `*.r2.dev` tem limite de velocidade e não serve para produção.

## 2. R2 [Paulo]

1. Menu **R2 Object Storage** → **Purchase R2 Plan**. A Cloudflare pede um cartão mesmo para o nível
   gratuito (10 GB guardados por mês, sem cobrança de tráfego). Nossa estimativa para o primeiro ano
   é de 7–8 GB; depois disso, US$ 0,015 por GB por mês.
2. **Create bucket**:
   - nome: `clubedojogo-public`;
   - localização: Automatic;
   - classe: **Standard**. A classe Infrequent Access não tem nível gratuito e cobra por leitura.
3. No bucket → **Settings** → **Custom Domains** → **Add** → `clubedojogo-img.<domínio>`. A Cloudflare
   cria o registro DNS sozinha. Espere o status ficar **Active**.
   - Deixe o **r2.dev** desligado.
4. Ainda em **Settings** → **CORS policy**, cole a política abaixo. Ela permite que o app leia as
   imagens. Os envios de fotos passam pelo nosso servidor, que confere tipo e tamanho, então o
   navegador não precisa gravar no bucket:

   ```json
   [
     {
       "AllowedOrigins": ["https://clubedojogo.<domínio>"],
       "AllowedMethods": ["GET", "HEAD"],
       "MaxAgeSeconds": 86400
     }
   ]
   ```

5. Volte à página do R2 → **Manage API tokens** → **Create API token**:
   - permissão: **Object Read & Write**;
   - escopo: **apenas o bucket** `clubedojogo-public`;
   - validade: sem prazo, ou um ano, se preferir trocar anualmente.

   Ao criar, a tela mostra **Access Key ID**, **Secret Access Key** e o **endpoint**
   (`https://<id-da-conta>.r2.cloudflarestorage.com`). O segredo aparece uma vez só.
6. **Não cole as chaves no chat.** Avise a equipe; o Claude abre um cartão privado para você colar
   cada valor.

## 3. Subdomínio do app na Vercel [Paulo]

1. No projeto da Vercel → **Settings** → **Domains** → **Add** → `clubedojogo.<domínio>`.
2. A Vercel mostra um registro `CNAME` (um destino como `xxxx.vercel-dns-0xx.com`). Na Cloudflare →
   **DNS** → **Add record**:
   - tipo: `CNAME`;
   - nome: `clubedojogo`;
   - destino: o valor que a Vercel mostrou;
   - proxy: **DNS only** (nuvem cinza). A Vercel emite o próprio certificado e não funciona bem atrás
     do proxy laranja.
3. Na Vercel, marque `clubedojogo.<domínio>` como domínio principal e configure o endereço antigo
   `*.vercel.app` para **redirecionar** para ele. Assim links antigos continuam funcionando.

## 4. Depois [equipe]

- [ ] Variáveis na Vercel (Production):
  - conexão com o bucket: `MEDIA_S3_ENDPOINT`, `MEDIA_S3_REGION=auto`, `MEDIA_S3_ACCESS_KEY_ID`,
    `MEDIA_S3_SECRET_ACCESS_KEY`, `MEDIA_PUBLIC_BUCKET=clubedojogo-public`;
  - endereços públicos: `MEDIA_PUBLIC_URL=https://clubedojogo-img.<domínio>` e
    `NEXT_PUBLIC_SITE_URL=https://clubedojogo.<domínio>`.
- [ ] Supabase → Authentication → URL Configuration:
  - **Site URL** = `https://clubedojogo.<domínio>`;
  - incluir `https://clubedojogo.<domínio>/**` em **Redirect URLs**;
  - manter o endereço antigo até a virada terminar.
- [ ] Publicar as imagens do CGDB no bucket. Primeiro em simulação, depois de verdade, e conferir
      contagem e bytes.
- [ ] No dia do deploy, copiar as fotos de perfil (passo do runbook) e conferir algumas no app.
- [ ] Conferir no celular: capas, galeria, foto de perfil, envio de nova foto e login por link
      mágico (o e-mail precisa apontar para o domínio novo).

## O que muda para quem já usa o app

- **App instalado (PWA):** quem instalou pelo endereço antigo continua abrindo o endereço antigo, que
  redireciona. Para ficar com o ícone no domínio novo é preciso reinstalar. Vale avisar no grupo.
- **Notificações do navegador:** ficam presas ao endereço onde foram ativadas. Depois da virada, cada
  pessoa precisa reativar no app. O app nativo (APK) não é afetado.
- **Login:** a sessão também é por endereço; todo mundo entra de novo uma vez.
