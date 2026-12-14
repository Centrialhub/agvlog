# Release: retomada de falhas temporárias e dependências por entrega

## Identidade

- Base: c5be3eed6473a2be85b10864bf3542fdf35a547d; repositório Centrialhub/agvlog.
- Alvo: agvlogistica.vercel.app; backend esperado https://qcvnsdrbcchaxvawcngk.supabase.co.
- Correção, teste focado e publicação autorizados pelo usuário, em checkout C: isolado após indisponibilidade do coordenador F:. Sem subagentes.
- Somente frontend. Nenhuma emissão fiscal, atualização de entrega produtiva, alteração de SQL/Edge, RLS/ACL ou limpeza de fila/dispositivo.

## Evidência e contrato

A inspeção produtiva da carga relatada encontrou 54 de 55 paradas entregues, 78 comprovantes e uma nota apenas com chegada registrada, sem resultado/comprovante. Logs do projeto têm timeouts de banco, mas não identificam por si só o conteúdo da fila específica do aparelho.

Dois bloqueios concretos no cliente: a recuperação automática não reconhecia códigos transitórios de Postgres/PostgREST; o predicado de predecessores da entrega incluía qualquer despesa/comando de outro cliente na mesma viagem.

O novo leitor reconhece 57014, 55P03, 40P01, 53300, 57P03 e PGRST000-003 como falhas recuperáveis do mesmo pedido. Retoma somente após o prazo persistido, preservando UUID, payload, hashes, fotos, tentativas e teto absoluto de 24. Nunca recupera automaticamente CAS, falta de autorização, validação ou conflito de integridade; não zera cooldown ou contadores.

Uma despesa independente ou chegada/saída/ocorrência explicitamente vinculada a outra parada deixa de segurar a entrega atual. A ordem da própria parada e de jornada, checklist e confirmação de carga é preservada; comandos legados sem parada explícita continuam conservadores. O ordenamento do worker operacional não é modificado; toda escrita continua sujeita aos guards nativos.

## Validação

- 131 testes passaram em driverDeliverySubmission, driverFlexibleDeliveryPredecessor, driverDeliverySyncBanner, driverDeliveryEnqueue e driverIndividualNoteProofsDatabase.
- Nove cenários de falha transitória persistida repetem exatamente o mesmo payload e ID, sem reenviar arquivos já enviados. Testes de predecessores preservam a própria parada e jornada/checklist/carga, isolam outras viagens e datas futuras e liberam somente dependências independentes.
- Testes existentes de falhas permanentes, integridade, quota e limites continuaram passando. Fixture SQL nativa de provas individuais/correções também passou, sem migração nova.
- ESLint dos arquivos alterados e diff check passaram. Build/publicação: registrar confirmação final.
- Gate completo/CI/typecheck global não executado, sem alegação de aprovação. Timeouts da infraestrutura e fila física do aparelho não são comprovados resolvidos por esta mudança.
- Não há acesso remoto à IndexedDB do celular do motorista. A retomada depende da nova versão carregada no aparelho com rede. Nenhum ACK foi fabricado e nenhuma entrega real foi utilizada como teste de escrita.

## Retorno

Restaurar o frontend c5be3eed6473a2be85b10864bf3542fdf35a547d. Não há formato persistido novo; o leitor anterior conserva os pedidos e contadores, mas pode voltar a exigir conferência dos códigos que esta versão recupera. Manter todos os arquivos, IDs e cooldowns. Rascunho de inclusão em carga corrente fica fora do commit/publicação.
