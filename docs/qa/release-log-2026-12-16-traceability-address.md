# Endereço do cliente na rastreabilidade

## Identidade e estado

Branch `codex/traceability-address-20261216`, checkout isolado em C: conforme exceção autorizada na conversa para indisponibilidade de F:. Alteração inicialmente preparada sobre `969b611e40c85ba8829d6ce61ea335f00ad73f2f` e combinada, sem conflito ou reescrita, com `df4e8927a62c65ab9352c5fa758a62184d554d99`, SHA público confirmado no alias em 16/12/2026. Trabalho do canhoto preservado em outro checkout.

O usuário autorizou expressamente a publicação imediata da rastreabilidade após informado dos bloqueios gerais anteriores. Essa instrução substitui, para este delta de frontend, a espera de coordenação indicada na preparação. Publicação limitada aos dois arquivos desta demanda, sem promover o candidato separado de canhoto ou aplicar SQL. Estado e SHA final devem ser conferidos pelo alias após deploy.

## Alteração

A consulta paginada existente passa a incluir rua, número, complemento, bairro, cidade, UF e CEP do cliente vinculado à nota. A lista ganha a coluna **Endereço do cliente**; o detalhe da nota e o CSV da página mostram o mesmo endereço. A origem é explicitamente o cadastro atual do cliente, sem apresentá-lo como snapshot do endereço histórico da NF. Campos ausentes são omitidos; cadastro sem endereço mostra **Endereço não informado**. Não há busca por nome, vínculo com fornecedor, consulta extra por linha, alteração de dados, permissões, banco ou Edge Function.

## Validação e limites

Em 16/12/2026: ESLint da página com zero warnings aprovado; três suítes existentes de rastreabilidade, quatro testes, aprovadas. Smoke do formatador real com endereço completo, CEP e cliente ausente aprovado. Diff sem erros de whitespace. São verificações locais; não comprovam uma versão publicada.

Os bloqueios gerais anteriores da base, documentados no candidato separado de canhoto (tipos, inventário de migrações, budget de bundle e baseline de tamanho), não foram alterados neste delta. A publicação já existente `df4e8927` tem Quality gate `49822813009` com falha em validate e cinco shards, database-and-e2e não executado. A autorização de publicação não transforma esse resultado em gate aprovado; não há alegação de homologação integral. Nenhum teste usou dados ou entregas reais.

## Promoção e retorno

Delta somente de frontend. Publicar pelo PR na branch padrão, preservando as demais alterações já publicadas, e confirmar SHA, origin do backend e código entregue pelo alias. Smoke autenticado de lista, detalhe e CSV em cliente com cadastro completo e incompleto permanece uma limitação enquanto não executado. Retorno pelo frontend anterior; sem migração, efeitos persistidos ou compensação de dados.
