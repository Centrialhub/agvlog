# Release — solicitação de reentrega pela operação — 2026-12-11

## Identidade e estado
- Responsável: Codex. Alvo autorizado pelo usuário: produção AGV, Supabase qcvnsdrbcchaxvawcngk.
- Base: b823ff9b3f1965d2608e6a4083df54d25d18eea6, build público anterior 2d4dddaeb12b06bd.
- Checkout isolado codex/manual-redelivery-request-20261211; sem editar fontes/serviços do revisor.
- Estado: banco aplicado, frontend em publicação. Sem Edge Functions alteradas.

## Problema e contrato
A tela de reentrega exigia resultado auditado e não oferecia caminho quando o motorista não registrava a baixa. O botão permanecia desabilitado. Agora a operação registra uma solicitação com motivo pela mesma tela; o administrador autoriza em Ocorrências e reentregas. Criar solicitação não altera entrega, não remove nota da carga e não simula atuação do motorista.

Nova request_operation_redelivery_v1(jsonb): associação ativa owner/admin/operator, tenant da sessão, revisão CAS do contexto nativo, bloqueio do grafo, vínculo atual único nota/parada/carga; recibo privado com RLS e sem grants diretos, repetição com mesmo UUID/payload/ator e deduplicação de pedido aberto por nota/alocação. Nenhum writer fiscal/financeiro alterado.
Apenas a origem controlada operation foi adicionada ao leitor de aprovação existente, com hash do corpo publicado d31292e9ca408afb374be0823c052738. Autorização continua exclusivamente owner/admin, com confirmação humana, revisão do saldo e writer auditado nativo; emissão fiscal conserva suas restrições. Alertas passam a incluir explicitamente essa solicitação, sem incorporar outros eventos internos.
Frontend conserva comando em localStorage antes do transporte, lock entre abas, timeout, validação do ACK por tenant/ator/nota/carga/UUID. Falha incerta mantém o pedido para recuperação. O fluxo antigo com saldo auditado foi preservado.

## Evidências — 2026-12-11, aproximadamente 19:21–19:24 UTC
- SQL nativo PGlite: operationRedeliveryRequestDatabase + driverRedeliveryApprovalDatabase: 9 testes passaram. Fixtures descartáveis, atores sintéticos. A função de associação ativa da fixture é substituto explícito; não demonstra configuração Auth real.
- Interface: OperationRedeliveryRequest + driverOccurrenceAlertsRead + RedeliveryApprovalPanel + DriverOccurrenceNotifications: 10 testes passaram. Pedido sem baixa, ACK, recuperação após falha e remontagem com UUID idêntico, permissões, listagem/alertas, confirmação administrativa.
- ESLint nos quatro arquivos de implementação alterados: passou.
- npm run build: passou em 28.00s. Avisos existentes de chunks grandes e comentários de pureza em zod.
- git diff --check: passou.
- Schema real e corpo da função de contexto conferidos antes do forward. Migração aplicada somente pelo SQL específico 20261211191749_operation_redelivery_request.sql; sem db push.
- get_issues crítico antes: security/performance/health completos, sem achados.
- Não foi realizado lançamento ou autorização na nota real, envio de mensagem, pagamento ou emissão fiscal como teste.

## Limites e retorno
Teste autenticado no aparelho do funcionário ainda precisa da validação operacional. Gate completo validate/unit shards/database-and-e2e e paridade global não foram executados nesta correção focada, conforme solicitação de agilidade; build não equivale a typecheck completo. Nenhuma aprovação fictícia do gate.
Retorno frontend: alias anterior b823ff9b; os dados de solicitações permanecem legíveis no painel de ocorrências. Não apagar recibos, eventos ou tentativas criadas. Banco aditivo pode permanecer; revogar execução do novo writer se suspensão operacional for necessária, preservando histórico. Não reverter nova tentativa removendo linhas.

## Colinha
1. Abra a carga e clique em Reentrega na nota.
2. Sem baixa do motorista: informe o motivo e clique Registrar solicitação pela operação.
3. Clique Abrir solicitação e autorização (ou Ocorrências → Ocorrências e reentregas → Reentregas).
4. Administrador: Autorizar reentrega → conferir itens e motivo → confirmar que não houve entrega → Confirmar autorização e liberar nota.
5. Nota liberada aparece em Agrupar NF-es para formar a próxima carga; o histórico anterior é preservado.
