# Release — incluir NF em viagem em andamento

## Identidade e autorização

- Solicitação atual: resolver o bloqueio de remanejo após despacho. Publicação previamente autorizada pelo usuário; coordenador F: indisponível já comunicado. Checkout isolado C:, branch `codex/running-trip-note-inclusion-20261215`, base pública `696e608fcde36de14d78730d8e95258ac2929261`.
- Alvo https://agvlogistica.vercel.app, Supabase `qcvnsdrbcchaxvawcngk`. Fontes e rascunhos anteriores de 14/12 preservados sem stage.
- Skill Supabase aplicado; changelog e documentação de funções consultados em 15/12. CLI 2.116.0; migração criada por `supabase migration new allow_running_trip_note_inclusion`.

## Contrato e retorno

- Migração incremental `20261215133259_allow_running_trip_note_inclusion.sql`. Snapshot sanitizado das seis funções publicadas em `running-trip-note-source-2026-12-15.json`; hashes guardam o preflight.
- O writer público existente conserva autenticação, membresia ativa, CAS, locks e o mesmo namespace/formato de idempotência. Para attach em carga ativa, delega a helpers privados sem EXECUTE para anon/authenticated/service_role. O caminho de planejamento original e a retirada direta permanecem protegidos.
- Permite uma NF sem carga por pedido, com todos os seus itens/produtos, em parada pendente do mesmo cliente ou nova parada com localização explícita. Exige viagem iniciada não encerrada, motorista e veículo consistentes, capacidade disponível e carga sem bloqueio operacional. Não modifica chegadas, saídas, baixas, comprovantes ou registros fiscais anteriores.
- Graph checks mantêm propriedade, cobertura documental e vínculos. O helper ativo aceita os estados legítimos das paradas já visitadas, sem fingir que toda a viagem está planejada. Não permite incluir em parada já visitada.
- Quantidade adicionada inclui produtos expandidos por trigger; correlação do ACK já publicada permanece compatível. RLS, ACLs públicos e tabelas não são ampliados. Wrapper v2 de localização permanece idêntico.
- Retirada: solicitar liberação na nota, autorizar administrativamente e liberar a NF para nova programação, pelo fluxo já publicado. Este release não apaga alocações históricas nem implementa detach destrutivo em viagem ativa.
- Retorno: restaurar somente `change_load_documents` e `get_load_document_change_context` do snapshot após conferir hashes atuais; conservar helpers privados sem grants. Notas já incluídas permanecem registradas, pois o formato persistido é o mesmo. Retorno de frontend sozinho não desfaz o contrato SQL. Não remover dados nem limpar filas/cookies.

## Evidências locais — 2026-12-15 13:32 UTC

- 6 arquivos, 63 testes focados passaram: runningTripNoteInclusionDatabase, unvisitedRedeliveryApprovalDatabase, documentChangesOutbox, unassignedInvoiceSearchFrontendDatabase, documentChangesFrontendDatabase, plannedFiscalDetachDatabase.
- O caso novo reproduz `load_locked` usando o reader anterior e executa a migração em PGlite descartável com funções publicadas capturadas, triggers de produtos e chamada nativa `change_load_documents_v2`. Verifica nova parada, dois produtos, localização, replay, conteúdo alterado, revisão obsoleta, capacidade/rollback, tenant, papel motorista, parada visitada, cliente diferente, viagem encerrada, resultado final e ACLs privados.
- Fixture alinha USAGE/EXECUTE de auth e SELECT/UPDATE de dispatch_stops aos grants lidos no alvo. Não reproduz toda a infraestrutura Auth/PostGIS/RLS/Storage. CI completo, concorrência multi-conexão e smoke autenticado produtivo não executados; não declarar aplicação inteira homologada.
- ESLint dos arquivos TS/TSX alterados passou. Build passou em 26,00 s com aviso conhecido de chunks.
- Saúde crítica do projeto antes da mudança: nenhum achado, cobertura security/performance/health completa.
- Nenhuma emissão fiscal ou escrita operacional em dados reais usada para teste.

## Promoção e verificação

Ordem: SQL específico com guarda de fontes, inspeção de contrato/ACL e consulta somente leitura do graph ativo; frontend; confirmação SHA/origem/bundle no alias. Registrar versão aplicada, hashes finais, PR e Vercel após promover. Sem `db push`.

## Colinha

1. Retirar: Cargas → abrir carga → pesquisar NF → Retirar da carga → Solicitar liberação para nova carga → registrar motivo; administrador autoriza e libera.
2. Incluir: Mover cargas → pesquisar NF sem carga → escolher carga de destino em andamento → Incluir na carga → escolher parada pendente do mesmo cliente ou nova parada com localização → informar motivo → Confirmar alteração.
3. Reimprimir o romaneio atualizado. A nota só aparece na nova carga depois da confirmação do servidor; recuperar o mesmo pedido se a resposta se perder.

## SQL aplicado — 2026-12-15 13:33 UTC

- `apply_migration` específico confirmou success; ledger `20261215133259`, nome `allow_running_trip_note_inclusion`. Arquivo gerado pela CLI às 13:26 foi renomeado, com SQL preservado, para alinhar a versão efetivamente registrada pelo serviço. Os 13 casos nativos passaram novamente após o alinhamento.
- Hashes MD5 pós-aplicação: context `86e6f33c79c851b787d3d2932d1ee317`; writer público `94832b412474b03fe793a7c67a36b711`; wrapper v2 preservado `3c0a0383e8d60401e0b448a72e544822`; helpers attach `bd32193a9e8594cdb4cceab8645e15ac`, graph `ed102d7f82c8f729813a2b0f6d2b111e`, lock `c27e8f6e8925f48a736f0914a7eddb66`.
- API pública continua authenticated-only nos dois contratos alterados. Helpers privados sem EXECUTE nos três papéis de API. Wrapper v2 mantém seus grants anteriores, sem mudança.
- Consulta somente leitura do graph ativo da carga relatada passou. Nenhuma NF foi retirada, incluída, baixada ou emitida para testar produção. Saúde crítica após DDL: nenhum achado, cobertura completa.
- Retorno guardado preparado em `running-trip-note-rollback-2026-12-15.sql`; não executado em produção.
