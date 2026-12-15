# Release: correção pela operação na própria ocorrência

Base 931d77a7f93c38de559c44cbd32caed8a0659dc6, Centrialhub/agvlog. Usuário autorizou em 15/12 continuar no checkout C: isolado após falha MODULE_NOT_FOUND do gate F:/AGVLOG. Implementar, testar e publicar autorizado na conversa; nenhuma frente congelada ou réplica do revisor usada.

## Comportamento

Ocorrências e reentregas → abrir registro → Editar ocorrência / baixa. Proprietário, administrador e operador podem revisar relato e prioridade, inclusive em registro encerrado. Tipos informativos podem ser trocados; resultados de entrega e subtipos de solicitação usam suas rotinas nativas, sem fabricar uma baixa pela troca de rótulo. O original, motivo, ator, antes/depois e pedido ficam em auditoria privada.

Na mesma janela, selecionar explicitamente a NF quando houver várias e usar Corrigir resultado (rotina auditada existente: entregue, parcial, devolvida, recusada, tentativa sem sucesso, não entregue) ou Reentrega (fluxo existente de saldo e autorização). A aprovação da reentrega continua separada; editar seu relato não libera a NF. Resultados legados sem auditoria, vínculos obsoletos, viagens canceladas e provas incompatíveis continuam sujeitos aos contratos nativos, sem bypass. Registro inicial não oferece parcial sem resultado anterior porque a RPC nativa não permite esse contrato.

## Banco e segurança

Migration criada pelo CLI e alinhada à versão do ledger MCP: 20261215102733_operator_event_amendments.sql. Aplicada apenas por apply_migration no projeto qcvnsdrbcchaxvawcngk; sem db push, alteração de funções antigas ou emissão fiscal. Antes: dois endpoints e tabela ausentes. Depois: tabela private.operational_event_amendments com RLS e sem INSERT/UPDATE/DELETE para authenticated; funções executáveis só para authenticated, com validação explícita de associação ativa owner/admin/operator e tenant/ator.

RPCs novas get_operator_event_edit_context_v1(uuid,uuid), amend_operator_event_v1(jsonb). Histórico privado de antes/depois, serialização por pedido, bloqueio da ocorrência, revisão SHA-256 e replay idempotente. Sem alteração de documento, POD, financeiro, autorização, anexos ou resolução via edição do relato. Pedido imutável salvo antes de transporte; resposta perdida recupera a mesma chave após remontagem. Alteração simultânea recusa formulário antigo.

Hashes pg_get_functiondef publicados: amend_operator_event_v1 96aa38b2bcdf319132039e7629d3382c64f12b2e5bf5848ca818afb10af48294; get_operator_event_edit_context_v1 aab8d2a6113afcde1d26fd9d943449eedbfc0cd35415d7cea4bc7dfe7daee208.

## Verificações e limites

- 108 testes focados distintos: 15 novos (SQL nativo PGlite e tela com edição real) e 93 regressões de correção/financeiro/contenção em quatro estágios de schema. Incluem viagem concluída, parcial, POD preservado, tenant/ator/papel revogado, owner/admin, payload adulterado, CAS e replay, seleção de uma NF e encaminhamento de reentrega.
- ESLint dos seis arquivos TS/TSX e diff check passaram. Build passou em 29,13 s. Typecheck global tem falhas preexistentes fora do delta; não equivale a gate global aprovado.
- get_issues antes: cobertura segurança/performance/saúde completa, sem críticos. Após DDL: segurança completa; avisos de MFA e execução authenticated de SECURITY DEFINER no projeto. Os endpoints novos usam definer para acessar auditoria privada e validar papel/tenant explicitamente, sem grants da tabela. Referência: https://supabase.com/docs/guides/database/functions#security-definer-vs-invoker.
- Não houve escrita de teste em notas/ocorrências reais, impersonação, limpeza de cookies/outbox, teste em aparelhos físicos ou smoke autenticado com gravação. Não se declara aprovação de CI global/database-and-e2e/staging integral.
- Frontend e alias exato a confirmar após merge. Backend já aplicado e compatível com frontend anterior, que não chama as RPCs novas.

## Retorno

Restaurar frontend base 931d77a7. As duas RPCs novas podem ter EXECUTE revogado de authenticated para desativar edição; não apagar auditoria ou dados. A edição não altera formato de entregas nem filas existentes. Rascunhos independentes de inclusão em carga em andamento foram preservados e excluídos do commit.
