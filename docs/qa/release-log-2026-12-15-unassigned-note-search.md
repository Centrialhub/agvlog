# Release: pesquisar NF sem carga dentro de Mover Carga

Base d6b32c623cc5a65cefc8a0e0cd010ba7cfdd34ab, Centrialhub/agvlog. Checkout isolado C: já autorizado na conversa; publicação após teste autorizada. Alvo agvlogistica.vercel.app / qcvnsdrbcchaxvawcngk. Rascunhos separados e frentes congeladas preservados.

## Resultado

Busca existente por carga/cidade preservada. Uma seção abaixo permite digitar o número exato da NF e pressionar Pesquisar NF/Enter. Consulta paginada no servidor (20 por página, contagem exata), filtrando tenant, inbound, número da NF, load_id nulo e deleted_at nulo. Não carrega catálogo de notas ao abrir a página nem busca apenas nas primeiras mil notas. Resultados identificam fornecedor/CNPJ, destinatário e cidade para diferenciar NFs de mesmo número.

Escolher Carga Destino e Incluir na carga, sem precisar Carga Origem. A confirmação reutiliza DocumentChangeDialog e a alteração auditada existente change_load_documents_v2, com destino/parada explícitos, motivo, revisão e idempotência. Se a nota já tiver sido vinculada, mudado de empresa ou a composição ficar obsoleta, continuam valendo os guards nativos. Não há escrita direta em fiscal_documents/load_items ou SQL novo.

Seleção fica presa à carga/notas escolhidas para a confirmação. Uma alteração digitada mas ainda não pesquisada desabilita os resultados anteriores. Inclusão em andamento ou sem confirmação bloqueia movimentação concorrente na mesma tela; a recuperação existente permite reenviar o pedido original, sem duplicar. Confirmação atualiza resultados e composições; a NF deixa de aparecer como sem carga.

## Verificações e limites

- Testes da nova tela executam inclusão SQL nativa em PGlite, conferem load_id, vínculo da parada, atualização da busca, pedido preservado após resposta perdida e replay sem duplicação de item. Busca testada com filtros/limite exatos, sem leitura inicial, sem NF já vinculada, exigência de destino e falha fechada em resposta de outra empresa ou já vinculada. Mock do transporte de leitura não equivale a PostgREST/Auth E2E.
- 80 testes focados distintos passaram: sete novos e 73 regressões de tela Mover Cargas, inclusão/retirada/recuperação e outbox, em seis arquivos. ESLint dos cinco arquivos TS/TSX e diff check passaram; build passou em 24,77 s. Alias público a confirmar após merge. Typecheck global tem falhas preexistentes já registradas nos releases anteriores e não foi declarado aprovado neste delta.
- Contratos publicados get_load_document_change_context(uuid,uuid,uuid[]) e change_load_documents_v2(jsonb) reconfirmados com EXECUTE authenticated. Nenhuma migration/Edge/ACL alterada; nenhuma nota operacional real movimentada durante testes. Não houve emissão fiscal, limpeza de dados, sessão impersonada ou teste em réplica do revisor.
- Gate global/staging/smoke autenticado com gravação não são declarados aprovados por testes locais. Preservadas as limitações nativas de composição e viagem iniciada; este delta não aplica o rascunho independente de inclusão em viagem em andamento.

## Colinha

Mover Carga → Buscar nota fiscal sem carga pelo número da NF → digitar número → Pesquisar NF → escolher Carga Destino → Incluir na carga → confirmar parada/destino e motivo → Confirmar alteração. Não selecionar Carga Origem neste fluxo.

## Retorno

Restaurar frontend base d6b32c62. Não há schema ou formato persistido novo; pendências de inclusão usam o formato de recuperação já existente, preservado.
