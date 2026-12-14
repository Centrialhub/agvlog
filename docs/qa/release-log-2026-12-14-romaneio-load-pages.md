# Release: uma carga por início de página no romaneio em lote

- Base: 1dfc14d1833798b47ee8af1ba9b71421e2b80753; Centrialhub/agvlog.
- Alvo: agvlogistica.vercel.app; backend esperado https://qcvnsdrbcchaxvawcngk.supabase.co.
- Correção, teste focado e publicação previamente autorizados pelo usuário, em checkout C: isolado após indisponibilidade do coordenador F:.

## Problema e resultado

A impressão em lote usava break-before:auto entre cargas. A alteração anterior para economizar papel nas cidades também permitia que a próxima carga começasse na mesma folha.

O separador entre cargas passa a usar break-before:page e page-break-before:always. Dentro da carga, as cidades continuam em fluxo, tabelas podem ocupar mais de uma página e cabeçalhos de tabela se repetem. Não se tenta colocar uma carga extensa inteira em uma única folha. O início impresso de uma nova carga não leva margem extra ou linha separadora. Cargas sem documentos são filtradas antes da numeração para evitar primeira quebra e contagens inconsistentes.

## Evidência

- Três testes do renderer passaram. Regressão gera uma carga vazia e duas cargas com três blocos de cidade; verifica HTML, regras CSS calculadas no DOM, totais independentes e numeração 1/2 e 2/2.
- ESLint dos dois arquivos e diff check passaram; build e alias público a confirmar.
- Teste valida o renderer e as regras de paginação; impressão física/PDF do navegador não foi ensaiada nesta rodada. Gate completo, CI global, banco e E2E não são declarados aprovados por esse teste.
- Sem mudança de SQL, Edge, dados de notas/cargas, emissão fiscal, fila ou autenticação.

## Retorno

Restaurar frontend 1dfc14d1833798b47ee8af1ba9b71421e2b80753. Não há formato persistido ou migration nova. O rascunho separado de remanejamento permanece fora do commit.
