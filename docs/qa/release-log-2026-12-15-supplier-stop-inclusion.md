# Candidato — inclusão de NF de outro fornecedor no mesmo endereço

Estado: publicação explicitamente autorizada pelo usuário em 15/12; promoção em andamento. Base e frontend público previamente verificados: eefcba72a0f7428820e668a3d930c63bb698b100 (PR112).

## Causa e comportamento

O log Postgres de 15/12, 16:40–16:45 UTC, registrou SQLSTATE 23514, finance_delivery_mixed_suppliers. A parada de destino já possuía documento de outro fornecedor. A mensagem genérica de realocação escondia essa causa.

A interface oferece “Nova parada no mesmo endereço da Parada N”. O operador seleciona explicitamente um ponto existente da mesma viagem, ainda pendente e com coordenadas válidas. É enviado o contrato já publicado, target_stop.mode=new. O backend cria uma parada independente, mantém autorização, tenant, revisão CAS, capacidade, idempotência e separação financeira. Não são copiados chegada, conclusão, prova ou dados financeiros. A localização registra a seleção do ponto existente na auditoria; não afirma uma nova geocodificação.

Nenhuma RPC, migration, política, trigger ou Edge Function alterada. O snapshot das funções financeiras publicadas foi incorporado às fixtures nativas para reproduzir o erro e verificar a solução. Não foram movimentadas notas reais.

## Validação local

- Vitest: sameAddressDocumentStop, runningTripNoteInclusionDatabase e documentChangesFrontendDatabase: 32 testes aprovados, 15/12, 17:44 UTC.
- PGlite executa as funções e os constraint triggers financeiros capturados do banco: a inserção na parada original é recusada e revertida; uma parada nova recebe a nota do outro fornecedor, sem duplicação no replay nem criação de comprovante.
- Interface com RPC nativa em fixture sintética confirma a escolha do endereço e uma parada distinta.
- ESLint dos seis arquivos TS/TSX alterados aprovado.
- Typecheck global: 25 erros em arquivos fora deste delta; nenhum erro nos arquivos alterados na execução final. O gate global não está aprovado.
- Build final aprovado em 24,44 s. Quality gate completo e smoke final autenticado não executados; os testes não comprovam publicação nem a inclusão real das notas relatadas.

## Publicação, coordenação e retorno

O AGENTS.md determina “Não avance integration/local ou publique esta task isolada”. O comando do coordenador falhou porque F:/AGVLOG/agvlog.mjs não existe neste ambiente. Depois de receber esse bloqueio e o resultado dos testes/gate, o usuário instruiu expressamente “publique!”, autorizando a promoção deste delta de frontend a partir do checkout C: isolado. Fontes e serviços do revisor permanecem preservados. A autorização não transforma o typecheck global em aprovado; as limitações acima continuam registradas.

Retorno: restaurar o frontend anterior. O payload mantém o formato existente, não há migração ou novo formato persistido a reverter. Paradas já criadas permanecem registros operacionais válidos e não devem ser apagadas para retornar o frontend.

Os rascunhos não rastreados de migration de 14/12 e de reutilização de parada, e o snapshot antigo de 14/12, não fazem parte deste candidato.
