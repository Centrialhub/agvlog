# Release — recuperação de inclusão e bloqueio por carga

## Identidade e autorização

- Responsável: Codex. Autorização direta do usuário em 15/12: “Eu preciso publicar”, após informar a indisponibilidade do coordenador F:/AGVLOG/agvlog.mjs e a restrição histórica de publicação isolada.
- Checkout isolado C:, branch `codex/document-recovery-scope-20261215`; base e versão anterior pública `455b068588e8c3c298cb6ecc3e14cf89ca174ffb`.
- Alvo: https://agvlogistica.vercel.app; backend esperado `https://qcvnsdrbcchaxvawcngk.supabase.co`.
- Escopo exclusivamente frontend e testes. Nenhuma migração, Edge Function, emissão fiscal ou alteração de dados reais nesta entrega. Os dois rascunhos não rastreados de inclusão em carga de 14/12 permanecem fora do stage.

## Defeito, contrato e retorno

Uma NF de reentrega pode restaurar vários produtos. O SQL nativo retorna `document_count=1`, `updated=1`, `added=2` nesse cenário. O frontend exigia `added=1` e rejeitava a confirmação válida, mantendo a solicitação indefinidamente. Além disso, qualquer pendência desabilitava pesquisas e cargas independentes.

A confirmação agora aceita contagem inteira segura de produtos maior ou igual à contagem de NFs; conserva a correlação exata de request, carga, ação, conjunto de documentos, totais e destino. A recuperação reenvia o mesmo pedido imutável. Alterações na mesma carga ou NF continuam protegidas; pesquisas e cargas independentes ficam disponíveis. Um lock breve por usuário/empresa serializa a checagem e persistência local antes de transportes independentes, evitando que a mesma NF entre em pedidos concorrentes.

Formato persistido v1 preservado. Retorno: promover o frontend anterior; ele lê os mesmos pedidos, mas pode reproduzir a falha de confirmação multiitem. Não apagar armazenamento local para retornar. Banco e Edge permanecem como estavam.

## Evidências locais — 2026-12-15 12:36 UTC

- ESLint dos dez arquivos TS/TSX alterados: passou.
- `vitest run` dos testes documentChangesOutbox, multiProductDocumentChangeRecoveryDatabase, unassignedInvoiceSearchFrontendDatabase, documentChangesFrontendDatabase, loadReallocationScreen e operationCorrectionFrontendDatabase: 6 arquivos, 69 testes passaram, 20,98 s.
- O novo caso executa SQL nativo em PGlite descartável: NF com dois produtos, resultado não entregue, reentrega autorizada, inclusão na nova carga, perda simulada da resposta e replay do mesmo UUID. Confere dois itens atuais, dois itens históricos e remoção da pendência somente após ACK válido.
- Casos de NF sobreposta, carga independente, rejeição comprovada, sessão/empresa, armazenamento inválido e resposta incompatível preservados.
- `npm run build`: passou em 28,79 s; aviso conhecido de tamanho de chunks.
- CI completo e smoke autenticado produtivo não executados; estes resultados não aprovam a aplicação inteira. Não houve escrita operacional produtiva para testar.

## Publicação

PR, SHA do merge, status Vercel e identidade do alias serão registrados após a promoção. Somente declarar publicado depois de conferir `release.json`, origem Supabase e conteúdo do bundle público.

## Orientação operacional

Atualizar a página. No aviso antigo, clicar uma vez em “Recuperar alteração” para confirmar o pedido preservado. A pesquisa continua disponível e outras cargas podem ser usadas. Se o servidor ainda não confirmar, o pedido original continua protegido para recuperação; não duplicar nem limpar cookies.
