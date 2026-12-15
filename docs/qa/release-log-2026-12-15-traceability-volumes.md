# Release — volumes e organização da rastreabilidade

## Identidade e escopo

- Base pública `95233616b8693a82fbfc20f4402e9325d4104475`; branch isolada `codex/traceability-volumes-layout-20261215`.
- Publicação autorizada pelo usuário no fluxo atual (“Eu preciso publicar”); coordenador F: indisponível já comunicado.
- Alvo https://agvlogistica.vercel.app, backend esperado https://qcvnsdrbcchaxvawcngk.supabase.co.
- Somente `Traceability.tsx`: lê a coluna existente `fiscal_documents.volume_count`, exibe Volumes na tabela e no detalhe, e inclui no CSV com a mesma ordem do cabeçalho. Zero é preservado; ausência fica explicitamente não informada (CSV vazio). Paletes não substituem volumes.
- Métricas de extração, contadores auxiliares e ações de diagnóstico movidos para o fim da página em seção recolhida “Diagnóstico de importação — consulta opcional”. Filtros, contadores operacionais e exportação normal continuam acessíveis no início.
- Nenhuma alteração SQL, Edge, Auth, RLS, dados operacionais, notas ou baixas. Não recupera valores ausentes das importações antigas: os XMLs originais continuam necessários.

## Validação

- ESLint do arquivo alterado e `git diff --check`: passaram.
- Regressões existentes traceabilityBoundedPageReportedBug, traceabilityProofStatusReportedBug e traceabilityEventFormValidation: 3 arquivos, 4 testes passaram. São verificações estruturais; não substituem smoke autenticado.
- `npm run build`: passou em 24,38 s em 2026-12-15 13:16 UTC. Aviso conhecido de tamanho de chunks. CI completo não executado nesta alteração de apresentação.
- Sem novos testes que apenas espelham o layout. Dados e contratos persistidos não mudaram.

## Retorno e verificação pública

Retorno pelo frontend anterior `95233616b8693a82fbfc20f4402e9325d4104475`, sem compensação de dados. Antes de declarar publicado, conferir SHA e origem em release.json, status Vercel e labels no bundle público. Os rascunhos não rastreados de 14/12 ficam fora do commit.
