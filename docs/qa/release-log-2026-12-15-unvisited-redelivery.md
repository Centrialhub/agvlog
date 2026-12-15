# Release: liberação administrativa de nota sem visita registrada

Base b94d9c1d4241580732d9bd964626da307beb70d5. Centrialhub/agvlog, checkout C: isolado já autorizado pelo usuário; alvo agvlogistica.vercel.app / qcvnsdrbcchaxvawcngk. Frentes congeladas, réplica e rascunho de inclusão em viagem iniciada preservados.

## Diagnóstico e comportamento

Consulta de leitura da NF 636356: documento 78583633-2f67-4f3c-9467-be04c2ea4858, carga 20260992/21c48b83-e501-46d9-a3cb-031f02daca8f, viagem a509f256-ede0-4c97-96cd-38ba2712c3a9 em trânsito desde 11/12 14:51 UTC. Parada f801e8b1-24f1-4f89-83e5-f0cfb2c7346a pendente, sem chegada; nota confirmed, zero outcomes/canhotos e sem emissão CT-e/NFS-e registrada. A retirada direta retorna load_locked, conforme contrato de composição após início da viagem.

A rota de solicitação/autorização de reentrega já existia. Foi reproduzido um segundo defeito: o contexto administrativo permitia autorizar uma nota sem resultado (whole_document), mas a confirmação falhava em operation_outcome_requires_arrival. Isso impedia devolver à programação uma nota não entregue que ainda não tivesse visita registrada.

Correção estreita: approve_driver_redelivery_v1 envia redelivery_approval_event_id à confirmação administrativa nativa. record_operation_document_outcome admite not_delivered em parada pending sem chegada somente para owner/admin ativo e evento aprovado, resolvido e vinculado ao mesmo tenant, ator, pedido, carga, nota, viagem e parada. Demais resultados, chamadas comuns, marcador arbitrário, operador sem papel administrativo, revisão fiscal, prova existente e resultado final continuam sob os guards anteriores. Data deve ser após o início da viagem e não futura. Nenhuma chegada, saída física, recebedor ou foto é criada. A liberação continua atômica, auditada e idempotente pelo fluxo existente de nova tentativa/saldo.

Na tela, load_locked da retirada passa a exibir orientação e o botão Solicitar liberação para nova carga, que abre Reentrega da única nota selecionada. Não executa pedido automaticamente; funcionário registra motivo e a administração confere/autoriza. Colinha pronta em docs/qa/colinha-liberar-nota-carga-em-transito.md. Depois de autorizada, a NF pode ser localizada pela busca sem carga em Mover Carga.

## Evidências e publicação

- 72 testes focados distintos em seis arquivos: oito novos (sete SQL nativo e um de UI) e regressões de aprovação, solicitação e resultado operacional. Reproduzem load_locked e a falha de chegada com corpo anterior; execução corrigida libera somente a NF alvo, mantém chegada/saída nulas, não cria POD e preserva outra nota. Cobrem replay, tentativa única, confirmação humana, operador forjando marcador, contexto obsoleto, saldo inválido, revisão fiscal e rollback. Sem relaxar assertions/skips.
- ESLint dos quatro arquivos TS/TSX e diff check passaram; build passou em 39,68 s. Testes locais de função/interface não equivalem a PostgREST/Auth/Storage ou gate integral. Sem smoke produtivo de escrita ou emissão fiscal. Não se declara typecheck global/CI completo/staging integral aprovado.
- Fonte autoritativa capturada em pending-redelivery-source-2026-12-15.json e hashes reconferidos imediatamente antes da aplicação. Anteriores: record_operation_document_outcome e330d0c746011e5420ed93f22f509488144c293391b51bb13706d27cab73fc6b; approve_driver_redelivery_v1 7b0cffeb1c429b274ce66665948d348429ca6c7e2f6efd9a895d23651fa44a1e.
- Migration criada por CLI e alinhada ao ledger MCP 20261215121047_approve_unvisited_redelivery.sql, aplicada especificamente por apply_migration. Novos hashes: record_operation_document_outcome 903f5ef6e0deddc523573badd37e5d1133fe3d00330f05acef7418aeb977ef4e; approve_driver_redelivery_v1 80217a6c16373c851b6ac1c9d5d0524b6495b143f603fc292807dbe6a1692d9e. Authenticated executa, anon não executa; nenhuma ACL ampliada, nenhuma função global de bloqueio alterada.
- get_issues crítico antes/depois da migration: sem críticos, cobertura completa de segurança/performance/saúde. Nenhuma identidade real impersonada, nenhuma solicitação/autorização da NF real executada nesta correção. Alias frontend a verificar após merge.

## Retorno

Frontend base b94d9c1d. Fontes originais dos dois writers preservadas no JSON permitem forward de retorno específico, sem apagar auditoria/filas. O corpo anterior rejeita novamente a aprovação sem chegada; não remover a exigência administrativa para retornar. Campo extra interno está apenas no hash/idempotência da chamada nativa; leitores/clientes anteriores continuam compatíveis. Preservar pedidos ainda sem ACK para replay original.
