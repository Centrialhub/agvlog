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

## Complemento dos áudios de 08/12 — avisos e relato completo

- Relatos anexados às 16:34:14 e 16:34:43: devoluções parciais não são percebidas enquanto a equipe usa outras telas; necessidade de aviso e acesso ao conteúdo completo, além de novos eventos selecionáveis.
- Leitura agregada em produção confirmou duas ocorrências parciais recentes com descrição e linhas de produtos. Isso não comprova todos os envios nem recupera uma fila retida no celular. Nenhuma ocorrência real foi criada ou alterada durante a investigação.
- Incluído sino no cabeçalho administrativo em todas as telas, exclusivo para owner/admin/operator. Consulta limitada às 30 ocorrências abertas mais recentes com `payload.source=driver_app`, excluindo baixas comuns `delivered`.
- Realtime acelera a atualização; polling de 10 segundos e retomada de foco/reconexão cobrem a indisponibilidade do canal. Novo índice parcial `operational_events_driver_alerts_idx` acompanha exatamente esses filtros. Não houve alteração na publicação Realtime; o polling funciona mesmo sem ela.
- Uma ocorrência nova abre aviso e toca uma vez quando o navegador libera áudio. Ocorrências históricas aparecem sem alarme ao iniciar. O aviso não rouba o foco de quem digita e fechar não resolve a ocorrência.
- Link do aviso abre `/events?event=<id>` e consulta a ocorrência específica com RLS, tenant explícito, usuário na query key e FKs verificadas no catálogo alvo. Não depende de filtros ou da página atual da tabela. Erro/escopo não validado oculta conteúdo antigo; retorno de outra empresa é rejeitado.
- Relato completo mostra descrição, NF, produtos separados e texto copiável. A descrição original repetida fica em um detalhe expansível. Nomes personalizados e subtipo histórico também aparecem nos painéis de relatos.
- Banco sintético: 2.000 baixas comuns, dez parciais e uma de outro tenant; leitura retorna só as dez corretas e EXPLAIN confirma uso do índice de avisos. Os testes novos de UI exercitam alarme único, foco preservado, erro após cache, troca de empresa/papel, link direto e texto completo.
- Verificação cumulativa: nove suítes, **170 testes passaram**. ESLint dos arquivos centrais alterados passou. A verificação de tipos dirigida revelou e permitiu corrigir a ordem de `abortSignal` antes de `maybeSingle`; permaneceu apenas a dependência anterior de `Array.at` em `operatorEventPagination.ts` sob o recorte ES2020. O gate geral continua não aprovado pelos erros externos registrados acima.
- Este complemento continua **local e não publicado**; a migração do catálogo agora inclui o índice de avisos, ainda não aplicado. Não confundir os avisos de ocorrências confirmadas com confirmação de um envio pendente no aparelho.
- Build cumulativo repetido em 11/12/2026 após a correção da leitura abortável: passou. Acesso de cliente existente: `/auth?access=client`, confirmado no código de Auth; login específico da J. Macedo não foi executado nesta tarefa.

## Promoção autorizada em 11/12

- Usuário autorizou expressamente publicar este pacote: “PUBLICA ... FEZ TESTOU POUBLICOU”, após ser informado de que reentrega, catálogo e avisos ainda estavam locais. Essa autorização excepciona a restrição anterior de publicação desta tarefa. Não inclui o pacote independente de primeiro acesso CNPJ.
- Base remota reconferida: `52bbb320dff5a379b6b3d89d93c421a8ec5b9f57`, também confirmada no alias público antes da promoção (build `477272b5df1d6265`).
- Repetição dirigida imediatamente antes de promover: nove suítes, **170/170 testes passaram**. Gate completo continua com as limitações previamente registradas; não houve alteração de workflows ou relaxamento de testes.
- Forward aplicado por `apply_migration` ao projeto `qcvnsdrbcchaxvawcngk`, nome `driver_event_catalog_and_occurrence_alerts`, versão de ledger **20261211174827**. Arquivo fonte `20261211144157_driver_event_catalog.sql`; diferença de timestamp reconciliada, não reaplicar por `db push`.
- Contrato live conferido após aplicação: RLS ativo, SELECT somente autenticado, sem INSERT direto autenticado, RPCs executáveis por authenticated e negadas a anon; índice de avisos válido. Verificações security/performance/health completas, sem achado crítico antes e depois. Nenhuma baixa ou mensagem real criada como teste; nenhuma Edge Function publicada.
- Frontend e smoke final em acompanhamento; atualizar evidência ao confirmar o SHA no alias.
