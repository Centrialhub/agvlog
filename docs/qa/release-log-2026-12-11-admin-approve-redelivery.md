# Aprovação administrativa da reentrega — 11/12/2026

Base `905e0bad1f10fb07045ddf025d5a6e164d292676`. Usuário solicitou que o admin autorize a solicitação do motorista e a nota volte ao planejamento da próxima carga/romaneio.

## Comportamento

- No detalhe de **Ocorrências → Ocorrências e reentregas → Reentregas**, administradores ativos veem **Autorizar reentrega**. Conferem a NF, saldo, medidas e justificativa; confirmação explícita libera para **Cargas → Agrupar NF-es**. O usuário escolhe a carga/data seguinte; a NF integra seu novo romaneio quando incluída nela. Não cria viagem, emite documentos ou paga valores automaticamente.
- Nova transação aprova a solicitação e libera a nota atomicamente, delegando o saldo à implementação nativa de `request_document_redelivery`. Em devolução parcial, libera somente o saldo não entregue, nunca os itens já entregues.
- Caso a solicitação seja de uma nota ainda sem resultado final, exige declaração humana de não entrega. Registra `not_delivered` pelo writer administrativo existente, na hora da conferência, e cria a nova tentativa pelo writer existente. Não simula chegada nem baixa de motorista. Ambos os passos e a aprovação são desfeitos se qualquer etapa falhar.
- Históricos, alocação anterior, canhotos e valores financeiros preservados pelo modelo de tentativas existente. Guardas fiscais nativas permanecem: notas emitidas que exigem revisão fiscal continuam bloqueadas, sem emissão/cancelamento automático. Nenhuma revisão fiscal é presumida pelo clique.
- Encerramento comum da solicitação passa a **Encerrar sem autorizar**, explicitando que não devolve a nota ao planejamento. Aprovação concluída fecha o detalhe e atualiza ocorrência, sino, composição e portal.

## Contrato e recuperação

- Forward específico `20261211184552_approve_driver_redelivery.sql`: tabela privada sem grants diretos, RLS ativo, reader/writer autenticados com associação ativa ao tenant e papel owner/admin. Não altera permissões ou fontes dos writers anteriores.
- Revisão vinculada à solicitação, NF/alocação e contexto nativo. Serialização por solicitação, locks de associação/grafo e CAS; tentativa de aprovação duplicada por outro comando é recusada. Repetição idêntica recupera o mesmo resultado, sem nova tentativa.
- Comando persistido no navegador antes do envio, com actor/tenant/solicitação, UUID e revisão. Timeout mantém o comando; **Recuperar autorização pendente** repete a mesma identidade. Falha definitiva de transação permite nova revisão; resposta incompatível não limpa o pedido. Locks do navegador impedem duplicação entre abas.
- Dependências live conferidas: `_lock_delivery_trip_graph(uuid,uuid)` `09d1f26d159716d66c588457e02cccd2`; `get_operation_document_context(uuid,uuid,uuid)` `6dfa1b18d9b725d645ab5d471afc7623`; `record_operation_document_outcome(jsonb)` `e60d99e43978adbb210344ec35ce4c0b`; `get_redelivery_context(uuid,uuid)` `29ef75e4b201aec3fefdf45a695e2843`; `request_document_redelivery(jsonb)` `e6ede068e43164ec69bbda9b9d3e2e24` (MD5 de pg_get_functiondef com CRLF normalizado). Índices de idempotência são separados por operação.

## Validação e promoção

- **57 testes distintos passaram** em seis suítes: aprovação SQL (seis cenários nativos), interface, recuperação após timeout, estados de falha da tela, banco de reentrega anterior e outbox anterior. Exercitados papel/tenant, confirmação humana obrigatória, revisão obsoleta, rollback, repetição, saldo, preservação fiscal e UUID idêntico na recuperação.
- Fixture PostgreSQL executa os writers nativos e a nova transação com atores sintéticos; a guarda de contexto de tenant é um helper de associação sintético. Não substitui staging completo/Auth/PostgREST; não houve nota, entrega ou emissão fiscal real de teste.
- ESLint passou. Build final passou em **33,83 s**. Quality gate completo mantém as pendências de base documentadas nas rodadas anteriores, sem mudar workflows/assertions para ocultá-las.
- Aplicar apenas este forward, conferir ACL/ledger e depois frontend cumulativo. Não usar `db push`, não aplicar na réplica do revisor, não publicar Edge Functions. Autorização vigente: usuário determinou testar e publicar os ajustes solicitados.
- Retorno: frontend anterior mantém banco e auditoria compatíveis; não apagar tabela/RPCs enquanto houver comandos salvos e não reverter notas/tentativas já autorizadas. Uma retirada definitiva exige reconciliar os comandos e aprovações existentes.
- Forward aplicado especificamente por `apply_migration` ao projeto `qcvnsdrbcchaxvawcngk`, nome `approve_driver_redelivery`, ledger **20261211185912**. Timestamp reconciliado com a fonte `20261211184552`; não reaplicar por `db push`. Reader/writer autenticados, anon negado, tabela privada sem SELECT/INSERT direto e RLS ativo conferidos live. Security/performance/health completos, sem achado crítico antes/depois. Nenhuma aprovação real executada pelo agente. Frontend em promoção.
