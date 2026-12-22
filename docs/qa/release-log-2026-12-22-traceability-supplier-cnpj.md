# CNPJ do fornecedor na rastreabilidade — 2026-12-22

## Escopo e contrato
Exibir CNPJ do fornecedor abaixo de Fornecedor / Remetente no detalhe da nota. Origem exclusiva: fiscal_documents.remitter_cnpj; sem usar o CNPJ do destinatário. Máscara reutiliza formatCnpj; valor ausente mostra Não informado.

## Validação
- ESLint de src/pages/Traceability.tsx: passou.
- TraceabilityPagination e TraceabilitySearchCancellation: 3 testes passaram em 2 arquivos.
- Vite build: passou em 29,39 s; avisos existentes de tamanho e anotações de dependência.
- Revisão do diff: um campo adicional na consulta e no tipo, import do formatador existente e uma linha no detalhe.
- Sem migração, Edge Function, gravação ou alteração de permissões.
- Full typecheck e quality gate completo não repetidos neste delta visual; baseline anteriormente registrado com erros externos ao delta. Smoke autenticado não realizado.

## Coordenação e retorno
Unidade F indisponível; usuário autorizou aplicar no checkout atual após informação explícita do bloqueio. Branch isolada a partir de origin/main 9f6f8476; arquivos de outras frentes preservados sem stage. Retorno: reverter somente este delta de frontend; nenhum dado persistido alterado.

## Publicação
Pendente de confirmação do SHA no alias público.
