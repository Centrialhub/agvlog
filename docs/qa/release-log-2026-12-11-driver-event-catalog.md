# Reentrega solicitada pelo motorista e catálogo de eventos

## Identidade e estado

- Base: `52bbb320dff5a379b6b3d89d93c421a8ec5b9f57`, checkout isolado `codex/driver-event-catalog-20261211`.
- Solicitação confirmada pelo usuário: **solicitar nova tentativa de entrega**. Não confundir com baixa de reentrega realizada.
- Estado: implementação local; nenhuma migração desta tarefa aplicada, nenhum deploy/push efetuado.
- A autorização anterior “aplica” foi específica ao índice do rastreador. Este pacote tem novo catálogo, RPCs e frontend e respeita a restrição de publicação isolada do AGENTS.md.

## Comportamento

- Admin: Configurações → Eventos do motorista (`/settings?tab=driver-events`). Administradores podem adicionar nomes, desativar e reativar. Não há exclusão de registros históricos.
- Motorista: Entregas → cliente → Lançar evento → Solicitar reentrega → selecionar NF e informar motivo. Disponível também em paradas encerradas de viagens concluídas iniciadas anteriormente, com autenticação e atribuição ainda válidas.
- A solicitação não reabre carga, emite documento, altera resultado, aprova despesa ou agenda automaticamente uma tentativa. A operação recebe uma ocorrência para organizar a nova entrega.
- Eventos personalizados são informativos, exigem seleção de NF e descrição, fotos opcionais. Não substituem tipos finalizadores. Catálogo atualizado a cada 30 segundos e ao recuperar foco; eventos padrão continuam disponíveis se o catálogo adicional falhar.
- O admin vê o nome específico na listagem, detalhes, busca e exportação textual de ocorrências. Nome/ID e nota escolhida ficam preservados no registro, inclusive após desativação do cadastro.

## Contratos e isolamento

- Forward novo `20261211144157_driver_event_catalog.sql`: tabela RLS `driver_event_catalog`, SELECT autenticado somente na empresa da requisição, ativos para membros e inativos apenas para administradores. Escrita direta e acesso anônimo revogados.
- `save_driver_event_catalog_v1(uuid,uuid,text,boolean,integer)`: escrita restrita a owner/admin ativo na empresa da requisição; CAS por revisão, repetição compatível e unicidade do nome por empresa. Não amplia permissões existentes.
- `driver_record_catalog_event_v1(uuid,uuid,jsonb,uuid)`: reutiliza `_lock_driver_delivery_stop`, atribuição do motorista, viagem iniciada, contexto tenant e locks existentes. Valida NF vinculada à parada e arquivos realmente armazenados no caminho daquela entrega. Não altera os writers legados.
- O writer legado de ocorrência não aceita viagem concluída. O novo writer estreito grava somente a comunicação/ocorrência e seu ACK idempotente, preservando estados e mantendo `visible_to_client=false`, `client_action_required=false`, `approval_granted=false`.
- Replay compara o pedido imutável antes de consultar alterações no catálogo, sem substituir UUID, arquivos ou informações de uma baixa salva. Reuso de identificador com conteúdo diferente é recusado. Eventos novos de um cadastro desativado são recusados.
- A troca de empresa/usuário desmonta o formulário administrativo; query keys incluem ambos. Definições e payloads não são globais entre empresas.

## Evidências e limites

- Banco PGlite descartável executa o forward e os writers reais da fixture de entrega: criação/ativação/CAS, RLS e escrita negada ao motorista/anon, outra empresa, identidade indevida, nota fora da parada, foto fora do escopo, solicitação após conclusão sem alteração dos estados, replay após desativação e conteúdo divergente.
- Fixture parcial de helpers de membership/auth; não é restauração integral de produção nem prova de concorrência entre conexões independentes.
- Frontend: fluxo real renderizado de solicitação em viagem concluída/NF devolvida; evento do admin aparece com nome e seletor de NF; formulário administrativo cria/desativa e descarta rascunho em troca de empresa; envio offline preserva request ID e usa o endpoint novo. As regressões de baixa/canhoto e fila continuam exercitadas.
- ESLint nos hooks/componentes centrais novos/alterados: passou.
- Quatro suítes focadas: **156/156 testes passaram**, comando `node node_modules/vitest/vitest.mjs run src/test/driverEventCatalogDatabase.test.ts src/test/DriverDeliveriesComponent.test.tsx src/test/DriverEventCatalogSettings.test.tsx src/test/driverDeliverySubmission.test.ts`, às 14:52 UTC. A suíte SQL foi repetida após proteger nomes de eventos padrão: **6/6 passaram**.
- Typecheck geral terminou com erros em módulos de importação/clientes/financeiro não alterados nesta tarefa; não foram ocultados ou corrigidos sem escopo. Um erro novo restrito à inferência de `photo_paths` da fixture foi corrigido com tipagem explícita. A verificação geral permanece **não aprovada**; não houve erro apontado nos componentes/hooks de produção deste delta.
- Quality gate completo, banco restaurado de staging, smoke final e publicação ainda pendentes. Nenhuma entrega, ocorrência ou mensagem real foi criada como teste.
- `npm run build`: **passou**, às 14:54 UTC (29,51 s). Nenhum bundle foi publicado.
- A fixture SQL com tipagem corrigida passou em `tsc --noEmit --module ESNext --moduleResolution bundler --target ES2022 --types node,vitest/globals --skipLibCheck src/test/driverEventCatalogDatabase.test.ts`. O typecheck completo segue com os erros externos ao delta descritos acima.

## Promoção e retorno

Aplicar somente o novo forward após revisar o contrato alvo, registrar a versão/hash atribuída e conferir RLS/ACL. Depois promover frontend sobre a árvore cumulativa atual; não substituir a migração de rastreador já aplicada em outra tarefa. Não existem Edge Functions novas.

Retorno compatível: voltar o frontend anterior mantém catálogo e comunicações intactos; os eventos usam o tipo operacional existente `outros`, com subtipo/nome/nota em `report_details`. Não remover tabela/RPCs enquanto houver envios locais dessa versão. Uma retirada definitiva exige inventário dos registros e revisão separada; nunca apagar solicitações ou canhotos para retornar.
