# Piloto do catálogo próprio

`pilot-20260908.jsonl.gz` é um snapshot portátil v2: 100 identidades/jogos publicados,
100 jobs, 133 candidatos e 100 versões com evidências. Não contém contas, clubes,
anotações, credenciais nem mídia. São fichas básicas revisadas por IA, não uma certificação factual
ou jurídica; 33 candidatos foram retidos e corrigidos antes das 100 aprovações.

Limitação histórica: 126 dos 133 candidatos iniciais (95 das fichas publicadas) trazem `model`
autodeclarado pelo agente (`gpt-5`/`GPT-5`), não metadado confiável de execução. A etapa final foi
corrigida para o controlador registrar modelo configurado e horário real de ingestão. Preserve os
registros antigos como evidência da limitação; não use seus modelos/datas declarados para calcular
custo ou prometer reprodutibilidade. A configuração usada nos comandos não é uma atestação do
modelo efetivamente servido pelo provedor.

Este arquivo v2 antecede o schema de enriquecimento v4 e não contém o canário Hades executado depois.
Novos exports usam o formato portátil v3 e incluem coortes, execuções, coletas e tabelas ricas; v1/v2
continuam importáveis. O estado vivo local nunca deve ser confundido com este checkpoint básico.

<details><summary>Restaurar e verificar</summary>

Prepare um PostgreSQL **vazio e separado**; configure `CATALOG_DATABASE_URL` explicitamente.
Execute `npm run worker -- migrate` (o comando aceita apenas loopback) e depois:

```sh
node --experimental-strip-types apps/catalog-worker/src/portable-snapshot.ts import data/catalog/pilot-20260908.jsonl.gz
```

O import recusa tabelas não vazias. Nunca aponte a restauração para o Supabase do aplicativo.
Para destino remoto, revise/aplique os schemas do catálogo no processo de deploy antes de importar.
O schema, contratos, prompts e ferramentas são versionados no monorepo; este arquivo é um checkpoint,
não o mecanismo contínuo de backup. Backups futuros com sugestões podem conter identificadores de
solicitantes: devem ser privados, não adicionados ao repositório sem revisão.

`npm run test:portability` exporta/restaura em outro banco local e compara todos os valores. Os
timestamps mantêm microssegundos; o formato v1 anterior permanece importável, mas não recupera
precisão que já tenha sido perdida em arquivos antigos. O teste atual cobre o formato v3 e 26 tabelas.

</details>
