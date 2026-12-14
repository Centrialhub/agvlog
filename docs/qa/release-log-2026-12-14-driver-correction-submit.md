# Release: salvar e enviar a correção do canhoto

## Identidade

- Base pública: 4b377132bf2125da7c3ec5635ee2d0f3aba55abe; Centrialhub/agvlog.
- Alvo: agvlogistica.vercel.app; Supabase esperado https://qcvnsdrbcchaxvawcngk.supabase.co.
- Autorização explícita do usuário para correção, teste focado e publicação no checkout isolado C: após indisponibilidade do coordenador F:. Sem subagentes.
- Alteração somente no frontend. Fonte SQL produtiva da correção e contexto foi consultada; nenhuma RPC, ACL, Edge, emissão fiscal ou registro produtivo foi alterado pelo release.

## Problema e comportamento

A tela exigia cinco caracteres de motivo mesmo ao anexar uma nova foto, deixando o botão desabilitado sem orientação específica. Depois de salvar, apenas enfileirava a correção, fechava o formulário e aguardava o replay geral.

Agora a nova foto permite o motivo auditado automático Atualização do canhoto da nota fiscal, preservando um motivo digitado quando informado. Sem foto nova, alterações de dados continuam exigindo motivo. Pendências de data, recebedor, foto e quantidades são explícitas. O mesmo pedido é gravado antes de iniciar imediatamente o envio online pelo transportador existente.

O formulário mostra que a correção foi salva no aparelho, separadamente da confirmação do servidor; permite continuar outras entregas. Ao reabrir, consulta a fila durável por empresa/ator/viagem/parada/nota e bloqueia nova captura/submissão enquanto o pedido anterior está pendente. Mensagens de conferência permanecem visíveis. Uma resposta válida direta ou do worker fecha a tela e anuncia Correção confirmada; eventos de outro ator/empresa/pedido são ignorados. IDs, fotos por nota, idempotência, retries, motivos, histórico e guards nativos permanecem preservados.

## Evidências e limites

- 111 testes iniciais passaram: DriverDeliveryCorrectionSheet, driverDeliverySubmission e driverIndividualNoteProofsDatabase. Um cenário SQL adicional passou, somando 112 casos únicos no conjunto.
- O cenário adicional executa a RPC nativa no PGlite isolado com objetos de Storage sintéticos: mantém prova anterior, grava o novo caminho e metadados apenas na nota escolhida, preserva a outra nota e aceita replay sem duplicar a prova. A fixture tem o contrato de Storage necessário ao writer; não ensaia câmera física ou gateway Edge real.
- UI: foto sem motivo digitado; envio imediato; confirmação só após ACK; reabertura de tentativa pendente sem duplicar; ACK estrangeiro ignorado.
- ESLint dos arquivos alterados, diff check e build passaram (22,41s).
- Gate completo/CI/typecheck global não executado, sem alegação de aprovação. Erros preexistentes de typecheck e timeouts de backend continuam fora da comprovação deste ajuste.
- Publicação e verificação do alias: pendentes no commit candidato. Teste final no aparelho depende da atualização; não se presume que uploads antigos ainda sem ACK tenham sido recuperados.

## Retorno

Restaurar frontend 4b377132bf2125da7c3ec5635ee2d0f3aba55abe. Sem formato novo de fila, alteração SQL ou Edge; leitor anterior compreende os mesmos pedidos. Preservar fotos, IDs e cooldowns. Rascunho não relacionado de remanejamento permanece fora do commit.
