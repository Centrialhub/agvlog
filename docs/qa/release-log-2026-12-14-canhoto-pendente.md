# Release — evento Canhoto pendente — 2026-12-14

## Identidade e estado

- Responsável: Codex; autorização explícita do usuário: “aplica”, após apresentação do checkout isolado em C: e do gate F: indisponível.
- Base: `866eeee3883a2c5eb3622dfee7201d0e6bebb92c`; alvo AGVLog / `qcvnsdrbcchaxvawcngk`.
- Estado: candidato frontend; publicação e SHA final a registrar após verificar o alias.
- Não altera banco, Edge Functions, permissões, emissão fiscal, fontes congeladas ou serviços do revisor.

## Contrato e risco

- Acrescenta CANHOTO PENDENTE ao catálogo padrão informativo do motorista, com seleção obrigatória da nota e motivo.
- Não exige foto, recebedor ou assinatura. Usa a RPC já publicada `driver_record_delivery_note`, tipo `outros`, mantendo `event_subtype`, `event_label` e `target_document_id` no relato.
- A operação exibe o rótulo pelo leitor existente `eventDisplayLabel`; não cria POD, não anexa foto a outra nota e não grava resultado de entrega.
- Mantém as restrições nativas de viagem iniciada/parada aberta. Não implementa anexação posterior de canhoto nem fechamento automático da ocorrência.
- Mantém gravação durável e idempotência existentes. Retorno: reverter somente o frontend; leitores anteriores já aceitam o evento informativo `outros` e seu relato.

## Evidências e limites

- 2026-12-14 17:34 UTC: Vitest `driverDeliverySubmission.test.ts` + `driverDeliveryEventReportedBugs.test.ts`: 103 testes passaram. Cenário novo exercita fila, replay, ACK, ausência de upload e seleção exclusiva da nota em payload.
- ESLint dos três arquivos de implementação: passou.
- Projeto Supabase: verificações críticas de segurança, desempenho e saúde completas, sem achados.
- Sessão administrativa do navegador expirada; sem lançamento real de ocorrência/entrega como teste. Teste de transporte utiliza mocks e não certifica execução SQL; SQL/RPC não foram alterados.
- Build de produção: passou em 35,09s; mantém aviso existente de chunks maiores que 512 kB, sem alterar limites. Publicação pendente de verificação do alias. Quality gate completo/staging não executados nesta mudança; não são declarados aprovados.
