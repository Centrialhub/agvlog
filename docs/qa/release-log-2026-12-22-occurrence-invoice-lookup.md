# Ocorrência por número da NF — 2026-12-22

## Objetivo e contrato
Nova pesquisa exata por número da NF no formulário Registrar Ocorrência. Consulta inbound da empresa ativa, excluindo notas excluídas. Seleção explícita entre resultados apresenta fornecedor, cliente e carga; não escolhe silenciosamente a primeira NF de mesmo número. Preenche cliente, carga e motorista da carga. Mostra mercadorias completas do invoice_products salvo, com quantidade/unidade, ou resumo existente se não houver itens estruturados. Contexto vinculado bloqueia edição manual dos vínculos até trocar a nota.

A gravação usa fiscal_document_id e os vínculos existentes em useCreateOperationalEvent, conservando contexto/revisão, outbox, confirmação e permissões. Nenhuma RPC nova, mudança SQL, baixa, chegada, movimentação de carga ou lançamento financeiro automático. Tipo, descrição e impacto continuam informados pelo operador. Ao mudar a pesquisa, empresa ou usuário, a seleção anterior é descartada; sucesso e recuperação confirmada limpam a seleção.

## Validação
- 14 testes distintos em 4 arquivos: lookup interativo (duplicidade, dados/produtos, limpeza, erro/vazio e retry), formulário, reset de empresa e frontend com comandos SQL reais em PGlite.
- Caso novo SQL: grava vínculo fiscal_document_id/load/client/driver sem alterar a nota nem criar resultado de entrega.
- ESLint: zero erros; 5 avisos preexistentes de hooks em OperationalEvents.
- Vite build final: passou em 26,41 s.
- Typecheck completo: 25 erros preexistentes fora dos arquivos alterados; nenhum erro nos arquivos deste delta. Não é gate global verde.
- Não executado smoke autenticado em produção nem quality gate completo hospedado.

## Coordenação e retorno
Checkout isolado derivado de origin/main 3f294732, com continuidade da autorização do usuário para aplicar no checkout acessível. Unidade F indisponível. Stage explícito somente do delta. Dados e arquivos de outras frentes preservados. Retorno: reverter frontend deste delta, preservando ocorrências gravadas e vínculo de NF suportado pela versão anterior.

## Publicação
Pendente.
