# Release motorista — 2026-12-08

## Identidade e escopo
PR #69 incorpora #68. Base anterior: 90021f254be5f7222f00c722344032a55aeb34c8. Somente frontend; nenhum SQL, Edge, Auth, RLS ou dado produtivo alterado.

## Comportamento
- Conferência rápida encaminha ao checklist existente quando o servidor exige o pré-checklist; não presume respostas nem inicia viagem sem confirmação.
- Viagem atual exclui estados terminais inclusive no fallback por cargas, preservando tenant, motorista e vínculo canônico; consulta atualiza a cada 30 segundos.
- Timeout conhecido do outbox volta a tentar automaticamente com os mesmos UUIDs e evidências, preservando limites e confirmação do servidor.

## Validação e autorização
109 testes focados passaram e typecheck passou no conjunto. PR #68 teve Quality completo verde (47897558884). Em 08/12 o usuário solicitou expressamente publicação imediata do conjunto sem aguardar nova rodada completa. O conjunto final não possui Quality completo confirmado; risco residual registrado, sem desativar workflows ou alterar assertions.

## Retorno e observação
Retorno frontend: base 90021f254be5f7222f00c722344032a55aeb34c8, preservando dados e outbox v1; leitor anterior exige tentativa manual. Conferir release.json do alias após merge. Não apagar dados locais dos motoristas. Nenhuma baixa real criada como teste; esvaziamento das filas nos aparelhos não verificado.
