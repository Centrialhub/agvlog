# Release — baixas por nota na mesma tela — 2026-12-14

## Identidade e estado

- Responsável: Codex. Pedido explícito: fotografar cada nota na mesma tela, recebedor/data comuns e baixas individuais no admin.
- Base `2b507347bf42b1e183cfd655ac157ebc068db2dd`; checkout isolado `codex/driver-invoice-batch-20261214`, autorizado em C: após indisponibilidade do coordenador F:.
- Alvo: AGVLog, Supabase `qcvnsdrbcchaxvawcngk`. Estado: candidato frontend; publicação a verificar no alias.
- Sem migrations, alterações de Edge, fiscal, permissões, dados reais ou serviços/réplica do revisor.

## Contrato e retorno

- Clientes com várias NF-es exibem Baixas por nota: todas as NF-es alocadas na parada, número, fornecedor, situação e captura individual. Recebedor/data preenchidos uma vez são congelados em cada envio. Notas sem foto não são enfileiradas.
- Um request id, rascunho durável, canhoto e chamada nativa de resultado por nota. Usa a fila IndexedDB existente, com isolamento tenant/ator/viagem/parada, hashes, política de recuperação e ACK existentes. Nenhum ACK é inventado nem comprovante copiado para outra nota.
- Falha ao salvar conserva o formulário/tentativa; notas já salvas não são duplicadas ao repetir. Enviadas ficam bloqueadas para troca de foto, preservando a identidade do pedido. Troca de escopo encerra a tela.
- A confirmação de cada nota vem do status fiscal atualizado, nunca apenas do desaparecimento da fila. Falhas de envio exibem tentativa/revisão por nota. Saída com fotos ainda não enviadas pede confirmação de descarte.
- A revisão fiscal inclui os status das notas. Por isso novos envios de lote, antes da primeira transmissão do resultado, conferem a composição atual: mesmos tenant/ator/viagem/parada, documentos, alocações, cargas e tentativas; alvo ainda na situação capturada; irmãos só podem progredir a entregue. Remanejo, cancelamento/recusa e alvo alterado bloqueiam com evidências preservadas.
- A revisão obtida é congelada em preparedDetails antes do primeiro dispatch. Retries reutilizam integralmente esse payload. Pedidos seguintes aguardam o anterior sem ACK. Serialização por parada e Web Locks entre abas quando disponíveis; o CAS nativo permanece obrigatório.
- Retorno frontend possível: campos de lote são extensões do JSON existente, sem mudança do envelope v1. Leitor anterior conserva bytes e IDs, mas pedidos posteriores do lote podem exigir conferência pelo gate fiscal antigo; não autoriza apagar/regravar o envelope para contornar isso.
- Não modifica nem agrupa resultados do admin: writer nativo por target_document_id e POD individual permanecem.

## Evidências e limites

- 2026-12-14 17:46 UTC: 171 testes / 5 suítes passaram: interface de lote, tela existente, envio/replay, contexto fiscal/serialização, SQL nativo de comprovantes individuais (PGlite isolado).
- SQL nativo verificou: apenas nota selecionada alterada; parada só finaliza após ambas; foto obrigatória em Tudo Entregue; comprovante não replicado; escopo estrangeiro rejeitado. Fixture parcial declarada no teste; não certifica toda a produção.
- Ajustes finais de acompanhamento/precedência: 103 testes de UI e envio repetidos, passaram; ESLint dos seis arquivos de implementação passou. Sem redução de assertions/skips.
- Build passou em 51,04s, mantendo aviso de chunks grandes sem elevar limites. Validação final após ajustes: 114 testes focados passaram e ESLint passou; caso adicional de foto tardia fora da ordem visual passou (3 testes da tela). Build final passou em 42,53s.
- Typecheck completo terminou com 24 erros em arquivos de outras frentes (ex.: ClientContactPicker/workspace_id, useFiscalDocuments e fixtures operacionais); nenhum diagnóstico nos arquivos de implementação alterados. Não foram alterados esses arquivos para mascarar o gate.
- Sem lançamento real como teste e sem smoke móvel autenticado (sessão administrativa expirada). Quality gate completo/CI/staging não certificados.
- Estado anterior e retorno: frontend PR93; banco/Edge intocados. Publicar somente frontend e conferir release.json e chunk servido.
