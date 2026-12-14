# Release — iniciar baixa online imediatamente — 2026-12-14

## Identidade e estado

- Responsável: Codex; pedido do usuário de envio online rápido, mantendo a recuperação das baixas do motorista.
- Base `91d583eb81b7986fcf30b2353aae1f4a8958e616`; branch isolada `codex/driver-immediate-send-20261214`.
- Alvo AGVLog / Supabase `qcvnsdrbcchaxvawcngk`; estado candidato frontend, publicação pendente de verificação.
- Sem banco/Edge novos, alterações de dados reais, permissões, serviços do revisor ou fontes congeladas.

## Contrato e retorno

- Evidências continuam salvas integralmente no outbox antes da primeira tentativa de rede. Falha no save não começa upload; offline não faz tentativa.
- Após o save, o online inicia `submit` imediatamente, sem esperar o listener/timer do replay global. Não espera o upload para liberar a tela.
- Usa o mesmo objeto/request id, single-flight, ledger/hash, backoff, CAS e serialização dos lotes. O replay concorrente compartilha o pedido; não gera outro evento ou POD.
- Callback de confirmação só após ACK nativo. Atualiza o status local daquela nota/parada imediatamente, sem aguardar o restante do replay. Um resultado queued/atenção não é confirmação.
- Erros continuam preservados no outbox e tratados pela recuperação existente. Não apaga fila/cookies nem força entregas sem evidência.
- Retorno: reverter somente frontend; não altera o formato persistido ou contratos RPC. Nenhum ganho elimina o tempo físico de upload/rede.

## Validação e limites

- 2026-12-14 18:01 UTC: 162 testes / 4 suítes passaram (início imediato, offline, save falho, ausência de ACK falso, lote, envio/replay e tela existente); ESLint dos três arquivos de implementação passou.
- Build passou em 25,25s, com aviso de chunks grandes já existente; nenhum limite de qualidade foi alterado.
- Teste adicional de concorrência imediato/replay passou: mesmo pedido durável, exatamente uma chamada nativa de resultado e callback somente após ACK; 107 testes de envio/início imediato passaram na última execução.
- Sem teste de baixa real. Typecheck completo da base tem 24 erros de outras frentes, registrado no PR94; full gate/CI/staging e smoke móvel autenticado não certificados nesta mudança.
- Verificação pública de release.json e assets: pendente. Banco/Edge permanecem os da base; plano de retorno é frontend PR94.
