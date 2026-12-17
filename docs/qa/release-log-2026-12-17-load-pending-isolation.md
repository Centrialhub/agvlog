# Log de release — pendências por carga e conferência de canhotos — 2026-12-17

## Identidade e escopo

- Checkout isolado: `codex/load-pending-isolation-20261217`, base `8ae3b2762b5a542db036a91c82fe99a20a3fa6b3`.
- Alvo: frontend `https://agvlogistica.vercel.app`, Supabase `https://qcvnsdrbcchaxvawcngk.supabase.co`.
- Usuário autorizou explicitamente concluir e publicar neste checkout C:, após informado sobre coordenador F: indisponível e proibição histórica da task isolada. Nenhum serviço, checkout ou dado de outra frente foi usado.
- Mudança exclusivamente frontend; sem migration, Edge, DML real ou emissão fiscal. Arquivos não rastreados de outras frentes preservados e fora do stage.

## Reprodução e mudança

1. Uma edição de cabeçalho incerta ficava em uma chave por empresa/usuário, bloqueando cabeçalhos de todas as cargas. O alerta mostrava a mesma pendência em cada carga. Agora conflito e aviso são limitados à carga (ou alvos de exclusão em lote); criação incerta continua conservadoramente global.
2. Requests legados v1 e seus bytes/UUID permanecem preservados. Outras cargas podem usar envelope suplementar v2, validado e limitado a 100 requests/1 MB, sob o mesmo Web Lock da sessão. Recuperação escolhe UUID exato; ACK elimina só aquele pedido. Formato desconhecido, inválido, quota e resposta incompatível falham sem apagar pedidos existentes. Contexto de empresa/usuário, CAS, autorização e contrato RPC permanecem iguais.
3. Salvar cabeçalho sem alterações não envia update. Botão do cabeçalho identificado explicitamente; conferências das notas continuam no writer auditado próprio.
4. A marcação Conferida salva automaticamente; Rec. Canhoto continua exigindo revisão/confirmacão de recebimento. Ajuda explícita e botão de revisão junto aos rascunhos. Não se presume recebimento de canhoto por ter conferido uma nota.

## Backend verificado — somente leitura

Em 17/12/2026, antes da publicação, funções públicas verificadas por `pg_get_functiondef`/MD5:

- `apply_load_aggregate_command`: `24f4a6323bef8343f4edfd6cd9db6ca9`.
- `get_load_operational_documents`: `7644da0ad6d2e348637dab079cbfb8f7`.
- `update_load_document_metadata`: `9478373c72650d8e2782f8c95d98cdd7`.

Writer de cabeçalho mantém lookup do ledger e replay por UUID antes do CAS. O hash difere do registro anterior em código legado de exclusão; não foi sobrescrito nem alterado neste release. Só caminhos update/replay são afetados pelo frontend. Funções compartilhadas de outras operações ficam preservadas.

## Validação

- Fixtures PostgreSQL/WASM isoladas, com atores sintéticos e rollback por teste; sem uso de réplica do revisor ou dados produtivos.
- Regressão nativa: carga A incerta permanece byte a byte; carga B salva, perde dois ACKs e recupera o UUID exato, com duas gravações e nenhuma gravação extra em A.
- Regressão nativa de canhoto: marcar Conferida, confirmar recebimento do canhoto, verificar `delivery_meta.rec_canhoto=true`, desmontar/abrir tela e verificar as duas marcações persistidas, sem baixa automática.
- Header sem alterações não chama writer. Cenários de erro/CAS, payload inválido, isolamento, quota e replay existentes preservados.
- Resultados finais de Vitest/build/lint/typecheck registrados antes do commit abaixo. Gate hospedado completo e smoke autenticado produtivo não substituídos pelos testes locais e não declarados aprovados.

## Retorno compatível

Não promover cegamente o frontend v1 enquanto houver envelopes v2: leitores antigos detectam versão futura e bloqueiam com segurança, sem apagar. Retorno funcional deve manter `loadAggregateOutbox.ts` e `useLoadAggregateCommand.ts` deste candidato (pode reverter somente a apresentação), ou recuperar todos os UUID v2 pelo candidato e confirmar ausência de pedidos v2 antes de voltar ao bundle antigo. Nunca remover chaves, cookies ou arquivos para simular recuperação. Os pedidos legados não são migrados e mantêm o corpo original. Nenhuma reversão SQL/Edge é necessária.

## Publicação e limites

Publicar apenas os arquivos explícitos deste delta. Verificar SHA completo em `/release.json`, origem Supabase e status Vercel no alias final antes de comunicar publicação. Pendências de navegadores reais não foram acessadas nem confirmadas remotamente; atualização do app e recuperação do pedido original continuam necessárias quando houver transação incerta da própria carga.

## Resultado local final

- Vitest: 47 testes / 5 arquivos aprovados (17/12/2026, 14:57:37 local; duração 11,97 s).
- ESLint dos dez arquivos alterados: aprovado, zero erros.
- Build Vite: aprovado, 33,19 s; avisos de tamanho de chunks preexistentes.
- Typecheck global: 25 erros preexistentes, nenhum nos arquivos do delta (log local load-pending-typecheck.log); não é declarado gate global verde.
