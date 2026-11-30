# Log de release — devolução parcial por produto — 2026-11-30

## Identidade e estado

Responsável: Codex. Checkout isolado em C:, conforme autorização explícita do usuário. Base publicada: 641ed405aa25184e83fd2abf1d63f3bf9c163f1d. Alvo: AGVLog / qcvnsdrbcchaxvawcngk. Estado: candidato, aguardando Quality gate completo antes de promover. PR, SHA e evidências finais serão registrados no PR e em artefato local de release para não alterar o candidato já ensaiado.

## Hipótese, risco e contrato

A importação lia as linhas XML mas persistia somente product_summary. A alocação criava um item de quantidade 1 por nota. Preservar invoice_products no delivery_meta e expandir cada nova alocação em linhas originais, com código, unidade e quantidade do XML. Não deduzir quantidades de resumos. Os totais fiscais permanecem no documento; peso e volume de transporte são rateados, com total exato e identificação de estimativa. Paletes ficam na primeira linha.

No aplicativo, marcar produtos separadamente e informar quantidade devolvida. O writer existente continua recebendo returned_items por UUID; o relatório inclui linhas descritivas para consulta do motorista e operação. Auth, empresas, limites de quantidade, tentativas, idempotência e snapshots imutáveis permanecem protegidos. A API do leitor mantém assinatura/grants, acrescentando metadados. Campos novos são opcionais no cache offline. Notas antigas importadas por XML sem linhas são sinalizadas; os XMLs originais são indispensáveis para recuperar os produtos. Reimportação de duplicatas não recupera automaticamente alocações antigas: não orientar esse procedimento como recuperação concluída.

## Estado anterior e plano de retorno

Postgres: preflight exige hashes dos dois leitores e security_invoker da view atual. Única migração nova: 20261130113909_invoice_product_items.sql. Sem db push, Edge ou emissão fiscal. Snapshot histórico sem source_product recebe normalização somente para o campo ausente/null, sem reescrita dos registros. Os forwards e manifestos anteriores são preservados. Retorno de frontend para 641ed405 deve manter o banco aditivo; não remover source_product depois de produzir histórico. Se houver falha de expansão, interromper novas importações e revisar SQL específico, sem apagar linhas históricas.

## Gates e comandos

- Typecheck passou localmente.
- 60 testes focados passaram: parser XML, expansão SQL nativa PGlite, histórico, repetição, autorização e componente de entregas.
- 3 testes adicionais de interface passaram: seleção independente, quantidade, aviso de resumo legado e detalhe compartilhado da devolução.
- Contrato SQL e fixture PostgreSQL descartável/rollback adicionados ao database-and-e2e. Fixture recusa ambiente sem os sete atores sintéticos .invalid; não rodar em produção.
- Quality gate exigido: validate, oito unit-tests, database-and-e2e. Resultado hospedado pendente.
- Advisor baseline consultado antes da mudança; pendências históricas não são removidas por este delta.
- Produção: reconfirmar ledger, hashes/grants e alias imediatamente antes da promoção. Não considerar build local prova de publicação.

## Matriz de fluxos críticos

| Fluxo | Evidência | Limite |
| --- | --- | --- |
| XML → produtos separados | invoiceProductSource.test e invoiceProductItemsDatabase.test | novos XMLs importados após atualização |
| Devolução de um produto | native outcome writer em PGlite e fixture PostgreSQL no CI | sem entrega real de teste |
| Motorista/faturista | DriverReturnProducts.test e componente compartilhado | smoke autenticado pendente |
| Histórico de reentrega | execução de remainder com snapshot pré-migração | sem reescrita do histórico |
| Notas antigas do print | inspeção confirmou resumo, sem quantidades de produtos | aguardando XML original; não recuperadas |

## Decisão e observação

Não promover antes do gate completo e preflight final. A entrega deve distinguir a correção das próximas importações da recuperação pendente das notas antigas. O usuário foi avisado e os XMLs foram solicitados. Nenhuma nota/carga será excluída ou reemitida para obter o teste.
