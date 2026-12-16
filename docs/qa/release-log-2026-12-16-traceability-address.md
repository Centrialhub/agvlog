# Endereço do cliente na rastreabilidade

## Identidade e estado

Base `969b611e40c85ba8829d6ce61ea335f00ad73f2f`, branch `codex/traceability-address-20261216`, checkout isolado em C: conforme exceção autorizada na conversa para indisponibilidade de F:. Candidato local, sem commit/push/deploy; commit e integração reservados ao coordenador conforme AGENTS.md. Trabalho do canhoto preservado em outro checkout.

## Alteração

A consulta paginada existente passa a incluir rua, número, complemento, bairro, cidade, UF e CEP do cliente vinculado à nota. A lista ganha a coluna **Endereço do cliente**; o detalhe da nota e o CSV da página mostram o mesmo endereço. A origem é explicitamente o cadastro atual do cliente, sem apresentá-lo como snapshot do endereço histórico da NF. Campos ausentes são omitidos; cadastro sem endereço mostra **Endereço não informado**. Não há busca por nome, vínculo com fornecedor, consulta extra por linha, alteração de dados, permissões, banco ou Edge Function.

## Validação e limites

Em 16/12/2026: ESLint da página com zero warnings aprovado; três suítes existentes de rastreabilidade, quatro testes, aprovadas. Smoke do formatador real com endereço completo, CEP e cliente ausente aprovado. Diff sem erros de whitespace. São verificações locais; não comprovam uma versão publicada.

Os bloqueios gerais anteriores da base, documentados no candidato separado de canhoto (tipos, inventário de migrações, budget de bundle e baseline de tamanho), não foram alterados neste delta. Gate completo da árvore combinada e smoke autenticado no alvo revisado permanecem necessários antes de promoção. Nenhum teste usou dados ou entregas reais.

## Promoção e retorno

Delta somente de frontend. Após revisão da automação/alvo e aprovação da árvore combinada, publicar frontend e verificar lista, detalhe e CSV em cliente com cadastro completo e incompleto. Retorno pelo frontend anterior; sem migração, efeitos persistidos ou compensação de dados.
