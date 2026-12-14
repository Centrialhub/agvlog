# Release — priorizar captura e envio sobre prefetch — 2026-12-14

## Identidade e estado

- Responsável: Codex; pedido de acelerar o Uran com envios em andamento, sem mensagem de conferência.
- Base `0e8c45330f7376bb29b3c0325d15e93448971db9`, checkout isolado `codex/driver-snapshot-refresh-20261214`, fluxo C: autorizado pelo usuário.
- Alvo AGVLog / Supabase `qcvnsdrbcchaxvawcngk`; candidato frontend. Publicação a conferir no alias.
- Nenhum SQL/Edge, permissão, envio real de teste ou alteração de dados operacionais. Réplica/serviços/fontes congeladas preservados.

## Evidência e hipótese

- Janela de logs 2026-12-14 17:55–18:10:09 UTC: 1.495 leituras fiscais de snapshot e 1.470 leituras de itens, contra 16 chamadas de baixa (todas HTTP200) e 2 comunicações HTTP200. A consulta geral da viagem era refeita por invalidações/retorno de foco enquanto fotos e confirmações estavam em curso.
- A chegada de baixas no servidor foi comprovada. Isso não comprova que todos os rascunhos do aparelho chegaram nem mede o tempo de upload de cada foto.
- Saúde do projeto: alerta crítico Data API; a janela também mostrou 119 HTTP500 em list_operational_events_page_v1. Esse erro de outra consulta permanece aberto; não foi ocultado nem tratado como aprovação de saúde geral.

## Contrato, risco e retorno

- Prefetch de todos os itens/snapshots só opera quando online e ocioso, sem formulário/câmera, lote, outbox pendente ou replay em curso. Cancela apenas os dois grupos de prefetch do tenant/ator/viagem atuais; os slots já em execução encerram sob o mecanismo existente, sem iniciar o restante após abort.
- A nota ativa mantém RPCs, qualidade, snapshot e CAS próprios. Os dados validados da nota ativa são incorporados ao cache de prefetch e à persistência offline existente, mesmo se a varredura inteira ainda não terminou.
- Retorno da câmera ao foco não dispara a varredura inteira. Quando o envio/editor fica ocioso, o prefetch pode retomar normalmente. Não remove a fila, backoff, histórico, comprovantes ou revisão fiscal.
- Limite: outras paradas ainda não lidas precisam aguardar prefetch ocioso ou sua primeira abertura online para terem snapshot offline. Nenhum ganho garante upload instantâneo em rede fraca.
- Retorno: somente frontend PR95; nenhum formato persistido ou RPC alterado.

## Validação

- 159 testes / 3 suítes passaram: tela real em React Query, agendamento/abort dos reads e envio/replay. O cenário novo invalida prefetch com o formulário aberto, verifica ausência de RPCs da varredura, permite refetch da nota exata e confere sua entrada no cache offline.
- ESLint do arquivo de implementação passou; git diff --check passou. Build passou em 21,84s, com aviso de chunks grandes existente e sem aumentar limites. Ajuste final de tipo usa DriverDeliveryItem validado na origem (mudança sem efeito no JS).
- Sem full gate/CI/staging/smoke móvel autenticado. Typecheck completo da base contém erros de outras frentes (PR94), não declarado aprovado.
