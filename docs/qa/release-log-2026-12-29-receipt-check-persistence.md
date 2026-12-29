# Persistência da conferência do canhoto — 2026-12-29

## Contrato e evidência antes da alteração

Base `8f9e2813451ef35a9e16726b6e6a8e7ebe3d5dbb`, branch separada `codex/load-check-persistence-20261229`. PR 138 de Nova Falta permanece preservado e não é incorporado neste delta. Checkout C: previamente autorizado; coordenador F: indisponível conforme verificação anterior.

As notas da imagem pertencem à mesma carga. Consulta somente leitura constatou as oito notas com `checked=true`, revisão 1, no histórico de Conferida. A carga possui 59 eventos de conferência. Para Rec. Canhoto, as oito notas estão elegíveis, com campo false e nenhum audit de recebimento nessa carga. Não há evidência de que um recebimento confirmado tenha sido apagado. A interface atual marca rec_canhoto apenas em rascunho de memória e exige revisão posterior, motivo e segundo salvamento; navegar antes disso perde o rascunho.

Objetivo: clique individual em Rec. Canhoto deve executar imediatamente a RPC auditada existente, mantendo identidade, revisão e tentativa. Mostrar confirmado somente após leitura/retorno do servidor. Sem gravação ao abrir a carga; sem associar automaticamente Conferida ao recebimento físico. O lote Preparar recebimento continua com revisão explícita. Outros campos administrativos permanecem rascunhos revisáveis.

## Preservação

Manter update_load_document_metadata, CAS, autorização, outbox idempotente por usuário/empresa/carga e recuperação exata após resposta perdida. Não usar update direto de delivery_meta, não marcar notas reais em nome da operação, não alterar baixa, tentativa ou financeiro. Rascunho de outro campo da mesma nota exige salvamento antes do clique de recebimento para evitar conflito de revisão.

## Validação e estado

Implementado; sem publicação, migrations ou modificações produtivas.

## Mudança e validação

- Clique individual chama somente update_load_document_metadata, com rec_canhoto, contexto/revisão da nota e motivo administrativo correspondente ao clique. O outbox existente preserva o mesmo pedido se a resposta se perder. O retorno validado e a releitura do servidor controlam a marcação; não há azul otimista no clique nem update direto em tabela.
- Progresso do recebimento pertence ao usuário/empresa/carga. Um retorno de sessão anterior não anuncia sucesso na nova sessão. Clique duplo é bloqueado imediatamente.
- Outros rascunhos da mesma nota exigem revisão antes do salvamento individual, evitando rebase implícito. Rascunho de outra nota permanece intacto. Lote preparado usa estado indeterminado e texto Pendente: salvar lote; pode-se retirar uma marcação desse lote sem mandar gravação nem descartar os demais campos.
- 78 testes em seis arquivos passaram; início 2026-12-29 19:36:37 UTC, duração 14,57 s. Incluem interface + PGlite, outbox, drafts, checks nativos, contexto/edição obsoleta, permissões, correção de tentativa e datas auditadas.
- No teste de interface foram executadas as quatro funções publicadas capturadas em receipt-check-contract-before-2026-12-29.json. As demais dependências são do fixture/migrations existentes; isso não substitui smoke autenticado hospedado.
- Ensaios verificam reabertura de carga com ambas as colunas marcadas independentemente, desmarcação explícita, recuperação de resposta perdida sem segunda auditoria, nenhuma alteração nos outcomes e nenhum salvamento de pagamento de outra nota. Teste de lote misto verifica ausência de gravação antes da revisão.
- ESLint dos dois arquivos alterados passou. Typecheck final: 26 erros preexistentes fora do delta; nenhum em LoadNotesPanel ou no teste alterado. O gate global permanece incompleto.
- Build final passou em 27,86 s e o scanner de artefato público passou. O orçamento continua falhando no App de aproximadamente 541,7 KiB, acima do limite de 500 KiB; não foi alterado o limite para aprovar o candidato.
- Logs locais: `%TEMP%/agv-receipt-check-release-tests-20261229.log`, `agv-receipt-check-typecheck-20261229.log`, `agv-receipt-check-release-build-20261229.log`.

## Retorno e pendências

Sem novo contrato de banco ou versão persistida de outbox. Frontend anterior continua lendo os campos salvos; seus rascunhos voltam ao fluxo anterior de revisão. Não apagar pedidos sem resposta ao retornar. Não há reconstrução de marcações que nunca foram enviadas; a operação confirma cada recebimento efetivamente conferido.

Estado: candidato para revisão. Gate completo/limite do bundle e smoke autenticado ainda pendentes; não publicado. Nenhuma conferência real foi marcada em nome do usuário durante a investigação.
