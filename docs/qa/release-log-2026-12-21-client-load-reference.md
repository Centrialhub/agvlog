# Referência de carga do cliente — 2026-12-21

## Problema e correção

Base pública: `c0d4f60a7b86182ee6e40414bc1255141a6c2977`. Branch `codex/client-load-reference-20261221`.

O parser comparava o comprimento de `xPed` com a referência extraída da observação e escolhia a mais longa. Isso tratava um identificador alfanumérico de pedido como carga, mesmo quando a observação identificava explicitamente `NroCarga` com um número menor.

O número de carga explicitamente rotulado e contendo dígitos agora precede `xPed` pela identidade do campo. Pedidos genéricos, OC/OS e lotes continuam como alternativas quando não há referência estruturada nem carga explícita. Adicionada regra auditável `numero_carga` para NroCarga, Nr. Carga e Número da Carga. O padrão genérico passa a exigir limite de palavra, evitando confundir Descarga com Carga.

Não há mudança na alocação de carga, no destinatário, nos resultados de entrega, nos valores ou na emissão fiscal. O cadastro e a extração financeira por contratante do release anterior permanecem intactos.

## Correção operacional pontual

Uma referência reportada foi corrigida usando exclusivamente a observação já preservada na NF-e e confirmação da carga AGV informada pelo usuário. A transação bloqueou a linha, conferiu empresa, NF, carga atual, valor anterior e texto de origem, corrigiu somente `client_load_number`, `client_load_source` e `updated_at`, e comparou o restante da linha integralmente antes/depois. Divergência abortaria a transação.

Valor e origem anteriores ficaram preservados na auditoria e nos metadados de correção. O registro de suporte usa proveniência administrativa e não assume a identidade de um motorista ou usuário autenticado. Não foi feita correção em lote, reimportação ou alteração das baixas.

## Validação e retorno

- 19 testes / 3 arquivos passaram: `clientLoadReferenceExtraction`, `documentParsersCsvOrdersHotfix`, `loadExtractionAuditReportedBugs`.
- Casos com XML realista sintético: carga explícita menor que código do pedido, seis formatos de rótulo, pedido genérico mais longo sem sobrepor xPed, Descarga sem carga e alternativa sem xPed. Nenhum dado real foi incluído nas fixtures.
- ESLint direcionado: sem erros. Build aprovado; versão pública/chunks serão conferidos após promoção.
- A transação produtiva retornou exatamente a referência extraída da observação e confirmou que o número da carga AGV foi mantido.
- Não foram alteradas RPCs, Edge Functions ou esquema; não há nova migração. Full hosted Quality gate, emissão fiscal e dispositivo físico não foram exercitados.
- Retorno do frontend não exige alterar dados ou esquema. Se houver necessidade de retornar a referência pontual, consultar a auditoria, conferir a revisão vigente e registrar uma nova correção administrativa; não apagar o histórico.

## Publicação

Pendente de confirmação do SHA, Vercel e artefatos do alias oficial.
