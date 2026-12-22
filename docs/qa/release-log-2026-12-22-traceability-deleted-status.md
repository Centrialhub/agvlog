# Rastreabilidade: nota excluída e recuperação pontual — 2026-12-22

## Diagnóstico e escopo

Base pública verificada: `3eb8336682e4c4a2a325a316363d4655667555ee`. Branch `codex/traceability-deleted-status-20261222`.

A nota reportada estava sem carga porque havia sido excluída anteriormente (`status=deleted` e `deleted_at` preenchido). A rastreabilidade, que inclui histórico, tratava qualquer situação fora de entregue/em trânsito como pendente. A inclusão em cargas corretamente recusava o documento excluído, criando uma aparente contradição.

O frontend agora consulta `deleted_at`, apresenta **Excluída** antes de derivar o estado da carga, oferece essa situação no filtro e a utiliza nas exportações. A nota permanece consultável no histórico e não entra na contagem de pendentes. Não foi removida a restrição de inclusão de documentos excluídos.

## Recuperação administrativa solicitada

Uma única nota foi recuperada após conferência de empresa/identidade e ausência de carga, tentativa, histórico externo, itens, alocações, resultados, comprovantes, títulos financeiros, marcadores fiscais e duplicidade ativa por chave ou número/remetente. Não foi selecionada carga de destino pelo suporte.

A transação foi ensaiada com rollback e depois aplicada, com bloqueio NOWAIT e pré-condições, alterando exclusivamente `status` para confirmed (disponibilidade cadastral, não entrega), `deleted_at` para null e `updated_at`. O restante da linha foi comparado integralmente antes/depois e divergência abortaria a operação. Estado anterior e motivo foram registrados em auditoria com proveniência administrativa, sem impersonar motorista/usuário.

Verificação final: uma nota elegível pelos filtros de disponibilidade e um registro de auditoria da recuperação. Nenhuma emissão fiscal, baixa, comprovante, liquidação ou movimentação bancária foi criada. Não houve restauração em lote.

## Validação

- 6 testes / 3 arquivos passaram: TraceabilityPagination, TraceabilitySearchCancellation, traceabilityEvidence.
- A regressão renderiza a página real com documento excluído, confere Excluída na linha, 49 pendentes em uma página de 50 documentos e permanência do histórico. Paginação com sentinela, ausência de count exact, hidratação limitada à página e cancelamento de busca permanecem cobertos.
- ESLint direcionado: passou. Build passou. Sem alteração de esquema, RPCs, permissões ou Edge Functions.
- Gate hospedado completo e smoke autenticado em dispositivo físico não foram executados. O retorno do frontend não reverte a recuperação administrativa; eventual compensação deve conferir o estado atual e gerar nova auditoria, preservando inclusões que o operador faça depois.

## Publicação

SHA, Vercel e artefato oficial serão registrados após promoção. Não reimportar nem excluir novamente a nota para atualizar a tela.
