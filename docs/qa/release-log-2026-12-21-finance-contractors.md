# Financeiro por contratante — 2026-12-21

## Estado e escopo

Correção solicitada e publicação autorizada explicitamente pelo usuário. Base pública conferida: `d7ffbfeea749099efad64417bad43039f3abdad7`. Branch `codex/finance-contractors-20261221`. Backend: `qcvnsdrbcchaxvawcngk`. Frontend ainda aguarda promoção neste registro inicial.

O diretório financeiro anterior reutilizava todos os clientes operacionais, incluindo destinatários. A previsão de fretes e a seleção de fontes de fechamento também filtravam pelo destinatário da NF. Agora o agrupamento comercial resolve o remetente pelo CPF/CNPJ completo, normalizado, em um único cadastro `is_supplier` da mesma empresa. Não há comparação por nome nem por prefixo de CNPJ. Ausência, duplicidade ou lote misto ficam sem contratante atribuído, com pendência visível.

O novo painel reúne NF-es, destinatários distintos, títulos e posições financeiras por contratante. As posições monetárias continuam usando o leitor financeiro validado existente, incluindo pagamentos, créditos, ajustes e parcelamentos; saldos inválidos não viram totais parciais. Datas de emissão das notas e criação dos títulos são identificadas na tela.

A identificação comercial é separada do devedor legal do título. `receivables.client_id`, valores, pagamentos, destinatários, notas, resultados, comprovantes e entregas não são regravados. O pagador já registrado permanece explícito quando diverge do agrupamento. Títulos sem origem fiscal conservam a parte manualmente escolhida; referências fiscais inválidas não são tratadas como títulos manuais. Este release não altera elegibilidade/emissão fiscal nem os comandos de faturamento ou recebimento.

## Banco e contrato

- Aplicada somente `20261221141343_finance_contractor_grouping.sql`, pelo conector, sem `db push`. O nome do arquivo local foi alinhado à versão efetivamente atribuída pelo ledger.
- Dois novos leitores públicos SECURITY INVOKER, autenticados, delegam a leitores privados com `finance_private.require_access`. Identidade da sessão, empresa ativa e permissões financeiras existentes permanecem obrigatórias.
- Helpers de resolução privados: somente o proprietário possui EXECUTE. Nenhuma tabela ou política de acesso nova.
- Cinco leitores publicados foram preservados por captura e alterados com pré-condições exatas de hash: carteira, resumo fiscal, página de recebíveis, previsão de fretes e fontes de fechamento. As validações financeiras originais permanecem intactas; somente agrupamento, filtro e campos de identificação comercial mudam.
- Definições anteriores, dependências de leitura e metadados de colunas estão nos quatro artefatos `finance-contractor-*-2026-12-21.json`. Não contêm registros de negócio ou credenciais.
- Verificação produtiva agregada de leitura: 285 títulos resolvem contratante; um permanece sem identificação. Nenhum devedor foi atualizado para obter esse resultado.
- Hashes e ACL de `record_operation_document_outcome`, `request_document_redelivery`, `approve_driver_redelivery_v1` e `change_load_documents_v2`: iguais antes/depois.
- Issues críticas do projeto: zero antes e depois. Advisors de segurança executados: apontam avisos existentes sobre funções e MFA; os novos wrappers públicos são invoker, helpers privados não são acessíveis diretamente e não foi aberta política/tabela.

## Validação

- 37 testes únicos em oito arquivos passaram: `financeContractorDatabase`, `financeContractors`, `financialSummaryFilters`, `receivablesPagedScreen`, `closingSourcesFrontendDatabase`, `closingDraftFrontendDatabase`, `financialPublishedLoadingStates`, `financialDialogReturnFocus`.
- A regressão nativa executa os leitores SQL publicados e a migração em PostgreSQL/PGlite isolado: 200 destinatários/títulos sob um contratante, CNPJ completo de filiais diferentes, ausência/duplicidade cadastral, busca por contratante, previsão por remetente, seleção de fechamento sem reescrever seu destinatário, tenant estrangeiro, motorista e ACL privada. Compara documentos e títulos completos antes/depois.
- Fixture: cadeia financeira real existente mais definições de leitura capturadas. Colunas auxiliares ausentes são restauradas como catálogo vazio, sem afirmar paridade integral de constraints, PostGIS ou Supabase hospedado. A restauração de declarações mutuamente dependentes adia a checagem de corpos até a execução; os leitores alterados são executados de fato. Os cenários novos não certificam todos os fluxos de crédito/pagamento; seus cálculos não foram alterados.
- Interface: SDK vinculado corretamente, resposta validada por tenant/ator/período/contratante, um grupo para 200 destinatários, clique seleciona o filtro, posição inválida oculta valores e resposta de outra empresa falha fechada.
- ESLint direcionado: zero erros; aviso anterior de dependência do `useEffect` em Receivables permanece.
- Build final: passou em 55,31 s; avisos existentes de tamanho/annotations.
- Typecheck da aplicação: mesmos 25 erros da base, nenhum nos arquivos desta alteração. O `tsc` da raiz não verifica a aplicação e não foi usado como evidência verde.
- Quality gate hospedado completo, smoke de escrita autenticada produtiva e dispositivo físico: não executados. Nenhuma emissão fiscal ou movimentação bancária de teste.

## Retorno

Não há novo formato persistido nem migração de dados. Retorno exige publicar o frontend anterior e restaurar, mediante novo forward revisado e comparação dos hashes vigentes, somente as cinco definições originais capturadas. Helpers novos podem permanecer privados sem uso; não apagar outboxes nem históricos. Uma troca isolada de frontend não restaura a semântica antiga dos filtros SQL. Não sobrescrever hotfix posterior com a captura deste release.

## Publicação

PR, SHA final, alias e chunks servidos serão registrados após a verificação da promoção. As Edge Functions permanecem inalteradas.
