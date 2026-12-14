# Release: ocorrências registradas nas entregas do motorista

## Identidade e autorização

- Base: 527ea074206ebdfd483b6cc8168f8d02e6215141; Centrialhub/agvlog.
- Destino: agvlogistica.vercel.app; backend esperado https://qcvnsdrbcchaxvawcngk.supabase.co.
- Usuário autorizou checkout isolado em C:, testes focados e publicação; coordenador F: indisponível. Sem subagentes.
- Somente frontend. Sem migrações, alterações de Edge, emissão fiscal, confirmação artificial de entrega ou mudança de dados operacionais.

## Problema e contrato

Canhoto pendente é uma ocorrência informativa já aceita pelo servidor, mas não altera o status da parada para entregue. O motorista via o mesmo cliente em rota e repetia o registro.

A tela passa a usar o histórico nativo e paginado de ocorrências da viagem selecionada. Canhoto pendente ou solicitação de reentrega aparecem com identificação de registro confirmado. Quando todas as notas da parada possuem uma dessas ocorrências, o cliente vai para a aba Com ocorrência. Uma única nota tratada não esconde as outras; avaria genérica, chegada, evento sem vínculo e envio apenas local não encerram nem ocultam a entrega. Estados terminais continuam em Concluídas.

O histórico usa a RPC existente, com validação de empresa/ator/motorista/viagem, páginas de 50 e cursor, sem nova consulta por parada. A confirmação de um envio atualiza esse histórico. Dados ausentes ou sem IDs mantêm o cliente em rota de maneira conservadora. O histórico adicional não é persistido como novo formato offline; sem leitura disponível, a parada não ganha confirmação presumida.

## Verificação

- 169 testes focados passaram inicialmente (submission, sync banner, página de entregas e classificação de ocorrências). Regressão adicional na página: 63 testes passaram com classificação, aba real Com ocorrência, duas notas e nenhuma baixa fabricada (170 casos únicos no conjunto).
- ESLint dos arquivos alterados e git diff --check passaram.
- Build e publicação: registrar resultado final após validação do alias.
- Gate completo não executado; não se afirma aprovação de typecheck global/CI/database-and-e2e. Há falhas preexistentes de typecheck e alerta Data API do backend em acompanhamento.
- A leitura produtiva encontrou um cliente com duas ocorrências específicas aceitas e quatro clientes ainda sem ACK/comprovante. Esta correção resolve a classificação do registro aceito; não confirma nem recupera por si só bytes que estejam apenas nos aparelhos.
- Fluxo real no celular do motorista permanece sujeito à atualização do app e observação com o operador. Nenhuma entrega real usada como teste de escrita.

## Retorno

Restaurar frontend 527ea074206ebdfd483b6cc8168f8d02e6215141. Nenhuma alteração de esquema, ACL, payload persistido ou fila local. Preservar fotos, IDs, cooldown e histórico. O rascunho separado de remanejamento de carga fica fora do stage/publicação.
