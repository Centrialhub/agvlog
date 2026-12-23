# Admin: substituir canhoto com carga finalizada — 2026-12-23

## Identidade e autorização

Usuário autorizou corrigir, testar e publicar a troca do canhoto pelo administrador com carga finalizada, preservando as baixas; autorizou expressamente o checkout disponível depois da falha do coordenador ausente em F:. Checkout isolado `running-load-inclusion-20261214/agvlog`, branch `codex/admin-receipt-replacement-20261223`, base pública `e240f72d580e4f50b861793e77be20916e00a89e`. Projeto Supabase `qcvnsdrbcchaxvawcngk`. Não foram alterados comprovantes ou baixas de clientes para testar. Os rascunhos não rastreados de outras frentes ficaram fora do stage.

## Reprodução, causa e correção

O ensaio nativo com carga `delivered`, viagem `completed`, comprovante e documentos vinculados reproduziu `duplicate key value violates unique constraint delivery_receipt_documents_pkey` tanto com JPEG quanto com PDF. O trigger `sync_delivery_receipt_nfse_after_insert_v1` já vincula NFS-e à nova versão. A cópia dos vínculos da versão anterior tentava inserir o mesmo par novamente. O teste antigo de substituição usava outra parada e não reproduzia esta combinação.

Forward específico `20261223233242_admin_receipt_replacement_document_links.sql`: altera somente a cópia em `replace_delivery_receipt_v1` para tratar conflito na chave `(receipt_id, document_reference_id)` e preservar o snapshot da versão anterior, com igualdade de tenant. Guard do corpo anterior normalizado `d9fc71947ebe54bc9238356b5db6ad66`. Fonte publicada anterior preservada em `admin-receipt-replacement-before-2026-12-23.sql`. Assinatura, guards, CAS, replay, grants e RLS mantidos. Sem novos writers de baixa/financeiro, tabelas ou Edge Functions.

Na interface, a ocorrência oferece acesso por NF/carga a **Corrigir foto do canhoto**. A página Canhotos usa **Corrigir foto / arquivo → Nova foto ou PDF → Motivo → Salvar novo canhoto**, explica a preservação da baixa e mantém o mesmo pedido/objeto ao repetir após perda da resposta com o formulário aberto. Após sucesso remove somente filtros de status/formato que esconderiam a nova versão pendente de validação. O histórico e o arquivo antigo permanecem preservados. Não reabre a carga.

## Validação

- 73 testes distintos em sete arquivos passaram: foundation nativa PGlite, dashboard, página, edição de ocorrência, correção de resultados, devolução física e canais de fornecedor. Os dois testes tocados por último foram repetidos: 20/20. Testes de UI executam o comando real do frontend com transportes simulados; o banco é exercitado separadamente por SQL real. Não se apresenta mock como prova de gravação SQL.
- Na fixture descartável, execução da RPC como `authenticated`/admin sintético com JPEG e PDF, CAS obsoleto recusado, repetição com a mesma resposta e uma única substituição, outro ator/tenant recusados, vínculos e snapshots antigos preservados. Comparação JSON integral antes/depois de `proof_of_delivery`, `dispatch_events`, `dispatch_trips`, `dispatch_stops`, `fiscal_documents` e `loads` sem mudanças. Fixtures sem pagamentos/emissão fiscal/envio de mensagens. A fixture não representa toda a infraestrutura de produção, nem ensaia o upload físico pelo gateway Storage.
- ESLint dos sete arquivos alterados: passou. Vite compilou em 37,74 s; verificação do artefato público sem mapas ou segredos reconhecidos passou.
- `npm run typecheck`: 25 erros preexistentes fora dos arquivos alterados; nenhum neste delta. `build:check` compilou mas falhou no orçamento já excedido de App: publicado anterior **554.279 bytes**, candidato **554.279 bytes**, ambos 541,3 KiB. Nenhuma redução de assertions/budgets foi feita para encobrir os bloqueios. Quality gate completo hospedado/baseline global permanece pendente; estes resultados não equivalem à aprovação global do ERP.

## Aplicação e verificação do banco

2026-12-23 23:32 UTC: aplicado exclusivamente o forward pelo conector, ledger confirmado `20261223233242`. Corpo novo MD5 `e5a4f5d056a0f6497105fc899295cee3`, normalizado `c5f0d601128ae34bd33ced9d2b203008`. `SECURITY DEFINER`, search_path vazio, ACL `{postgres=X/postgres,authenticated=X/postgres}` preservados. Trigger e PK causadores conferidos no catálogo publicado. Issues críticos antes: zero, cobertura security/performance/health completa. Sem `db push` ou publicação de Edge.

## Publicação, smoke e retorno

PR/candidato e alias final serão registrados após a publicação. O backend corrigido é compatível com o frontend anterior e não altera o formato persistido de pedidos/respostas. Preferir manter o forward em um retorno do frontend; restaurar a fonte SQL anterior reintroduziria o erro de vínculo duplicado e só deve ocorrer após revisão específica. Uma publicação não comprova estabilidade global ou uma janela de observação operacional.
