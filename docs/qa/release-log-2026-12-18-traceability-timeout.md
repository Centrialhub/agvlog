# Log de release — timeout da rastreabilidade — 2026-12-18

## Identidade e contrato

- Branch `codex/traceability-timeout-20261218`; base pública `d8b207391efa1da01f86f19085ff00882c9a1979`.
- Alvo: `https://agvlogistica.vercel.app`, Supabase `qcvnsdrbcchaxvawcngk`. Usuário autoriza correção/publicação operacional nesta sequência, inclusive checkout C: após indisponibilidade comunicada do coordenador F: histórico. Outros serviços/checkouts/fontes não tocados.
- Relato: tela mostra canceling statement due to statement timeout. Não atribuído a cache/atualização. Logs confirmam cancelamentos. pg_stat_statements da consulta com colunas atuais de endereço registra 161 chamadas, média 6074,4 ms, máximo 7932,8 ms; outra variante atual, 45 chamadas, média 5429 ms, máximo 7907,2 ms.
- Consulta usava COUNT exato do período em toda página/pesquisa (pgrst_source_count), somado aos joins e avaliação RLS. Índices ordenados existentes só cobriam deleted_at IS NULL, enquanto esta tela inclui histórico/excluídos.
- Changelog e documentação select/abortSignal Supabase conferidos, sem atualização de SDK/configuração: https://supabase.com/changelog.md e https://supabase.com/docs/reference/javascript/select.

## Correção

- Não solicita contagem global síncrona. Busca no máximo 51 documentos, apresenta/hidrata 50 e usa a linha extra somente para habilitar Próxima. Página 2 começa na linha 50: sem perda/duplicação em conjunto estável, ordenado por created_at DESC, id DESC. Filtros existentes, abortSignal, colunas/endereço, provas e histórico preservados.
- Texto exibe número da página e quantidade nela, sem fingir um total global. Cartões e exportação já delimitados à página continuam assim.
- Índice não parcial fiscal_documents_traceability_order_idx (tenant_id, created_at DESC, id DESC), abrangendo histórico sem alterar sua visibilidade. Não muda funções, policies, grants, Auth, dados de notas, eventos, baixas ou saldos.

## Banco — aplicação estreita revisada

- Migration criada com CLI 2.116.0, comando migration new após --help. Ferramenta apply_migration atribuiu versão `20261218124416`; arquivo novo foi alinhado ao ledger confirmado, sem reescrever migration existente.
- Aplicado somente CREATE INDEX específico, lock_timeout 2 s e statement_timeout 30 s; sem db push nem replay histórico. Tabela estimada em 5893 linhas / 10,7 MB, antes do DDL. Índice confirmado indisvalid=true e indisready=true, com definição exata.
- Consulta física de 51 IDs medida antes: Seq Scan + Sort, 2755 linhas elegíveis percorridas, 1316 shared hit blocks, execução 9,414 ms. Depois: Index Only Scan no novo índice, 51 linhas, 50 shared hits + 2 reads, execução 1,089 ms. Essa medição administrativa não inclui RLS/joins e NÃO é apresentada como tempo total do operador. O ganho maior esperado vem de retirar o COUNT com RLS de todo o período.

## Validação local

- Dez testes / sete arquivos aprovados, 2026-12-18 12:44:57 UTC, duração 4,86 s.
- UI real sob transporte controlado: ausência do pedido count, 50 linhas exibidas, sentinela não hidratada/exportada, próxima página correta e botão desabilitado no fim; cancelamento de buscas anteriores preservado.
- SQL nativo PGlite: 20 mil documentos de duas empresas com histórico/excluídos; executa migration, valida índice usado pelo planner, cardinalidade preservada, fronteira entre páginas e leitura de outro tenant negada por RLS sintética. Fixture descartável, sem dados reais ou serviços do revisor.
- ESLint focal e diff --check aprovados. Build aprovado em 28,67 s, avisos de tamanho preexistentes.
- Typecheck global anterior tem 25 erros fora do delta; não declarado verde nesta rodada. Gate hospedado completo e smoke autenticado produtivo permanecem não comprovados. Nenhum teste fiscal ou uso de credenciais reais.

## Promoção, retorno e observação

- Ordem: índice aplicado e verificado, depois frontend. Confirmar merge SHA em release.json, origem Supabase e bundle sem count exato antes de comunicar publicação.
- Retorno frontend é compatível mantendo o índice (aditivo); não remover pedidos/cache/localStorage. Remoção do índice só se necessária em janela revista, conferindo definição e dependências antes; não é necessária para voltar o frontend.
- Não afirmar estabilidade geral ou recuperação de uma sessão real sem observação. Comparar novas chamadas no pg_stat_statements após tráfego representativo. Arquivos não rastreados de outras frentes permanecem fora do stage.
