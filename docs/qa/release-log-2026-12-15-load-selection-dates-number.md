# Release — destinos em andamento, datas de conclusão e número curto

## Identidade e escopo

- Branch `codex/load-selection-completion-label-20261215`, base pública `8a3b39940fc74ffcc3de948bff08ecef5ceedf52`. Publicação autorizada pelo usuário no fluxo atual; checkout isolado C: após indisponibilidade do coordenador F: já comunicada.
- Alvo https://agvlogistica.vercel.app, Supabase `qcvnsdrbcchaxvawcngk`. Sem emissão fiscal, alteração de notas reais ou reconstrução de baixas para testar.
- Corrige filtro remoto e local de Mover cargas, incluindo `in_transit` e `partial_delivery` como destinos. Cargas iniciadas não viram origem de transferência direta; para destino em andamento a tela orienta a inclusão de NF sem carga e conserva a liberação administrativa para notas de outra carga. A carga relatada Salinas foi encontrada como ativa; a ausência era causada pelos filtros de preparação no frontend.
- Migração incremental `require_admin_load_completion_dates` acrescenta, após locks e validação da transição, exigência de `gate_departure_at` e `arrival_at` salvos, com chegada não anterior à saída, para conclusão manual via `transition_load_status_v1`. Fonte capturada em `manual-load-completion-source-2026-12-15.json`, hash anterior `7dfb7f53638dcf52230c883ce8f0b11e`. Auth, tenant, grafo, histórico e auditoria preservados. Nenhuma data automática inventada; início do motorista e outras transições não mudam. Replay de status já concluído permanece sem alteração.
- Rótulos de carga canônicos com oito dígitos exibem somente os quatro finais em lista, Kanban, detalhe e seleção. Exemplo 20261009 → 1009, 20260997 → 0997. IDs, número persistido, documentos fiscais, payloads, romaneios e buscas mantêm o identificador completo; referências personalizadas não são cortadas.

## Evidências

- 6 arquivos, 67 testes passaram: manualLoadCompletionDatesDatabase, loadReallocationScreen, loadNumberLabel, useTransitionLoadStatus, driverTripLoadDatabase, unassignedInvoiceSearchFrontendDatabase.
- SQL nativo em PGlite descarta transição sem datas/horários invertidos sem mudar status ou histórico, aceita datas salvas e mantém repetição idempotente. Guard de escopo e início do motorista preservados. Fixture é específica; não representa Auth/RLS/PostGIS completos nem concorrência com múltiplas conexões.
- Teste da tela prova destino iniciado disponível, origem iniciada indisponível, pesquisa de NF habilitada e ausência de escrita ao selecionar. Exigência das datas recebe mensagem clara no hook.
- ESLint dos arquivos alterados passou; `npm run build` passou em 42,60 s. CI completo e smoke autenticado produtivo não executados.
- Nenhum achado crítico no preflight de saúde, com cobertura completa.

## NF adicional relatada

A investigação somente leitura encontrou registro excluído em novembro ainda vinculado a carga cancelada, sem provas ou resultados de entrega. A busca de NFs sem carga corretamente não deve aceitar esse registro como ativo. Não restaurar por dedução, reimportar duplicata ou apagar vínculo histórico: recuperação de registro é frente separada e depende da carga pretendida, solicitada ao usuário. Os índices fiscais únicos também abrangem excluídos; reimportar o XML não é solução presumida.

## Retorno e promoção

Aplicar somente a migração revisada com guarda de hash, conferir ledger/ACL/definição, publicar frontend e confirmar SHA/origem/bundle no alias. Retorno SQL restaura a função original capturada, sem remover datas ou histórico. Frontend anterior continua compatível, mas deixa de listar destinos em trânsito e pode mostrar códigos técnicos da nova validação; retornar SQL junto se necessário. Sem `db push`. Rascunhos não rastreados de 14/12 preservados fora do commit.

## Banco aplicado — 2026-12-15 15:27 UTC

`apply_migration` específico confirmou success, versão `20261215152703`, nome `require_admin_load_completion_dates`. Arquivo da CLI alinhado ao ledger efetivo; SQL funcional preservado. Contrato final `transition_load_status_v1` MD5 `25740aa22f4ff2809c9f66660c59a321`, guardas presentes, anon sem EXECUTE e authenticated autorizado. Nenhum achado crítico depois da DDL, cobertura completa. Retorno guardado preparado em `manual-load-completion-rollback-2026-12-15.sql`, sem execução produtiva.
