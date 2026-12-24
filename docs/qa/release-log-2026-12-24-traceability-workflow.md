# Rastreabilidade: consulta completa e rotina de agendamentos — 2026-12-24

## Identidade e escopo

Usuário pediu organização familiar ao sistema anterior, dados complementares copiáveis, atalhos de cliente/carga/CT-e e correção dos filtros/relatórios que aparentavam limitar a pesquisa a 50 notas. As imagens do sistema anterior são referência de trabalho; não foram tratadas como telas do AGVLog. Publicação autorizada pelo fluxo vigente de corrigir/testar/publicar, no checkout disponível já autorizado explicitamente.

Branch `codex/traceability-workflow-20261224`, base `eca8839ae83988a70278cde0907c2cf115ada3bc`. Alias antes: mesma base, build `8c0b068a70aeddc5`, backend `qcvnsdrbcchaxvawcngk.supabase.co`. Rascunhos de outras frentes não rastreados permaneceram fora do stage. Sem DDL, migrations, novas RPCs ou deploy de Edge; somente leitores existentes com tenant e RLS, composição da tela e testes.

## Causa e implementação

A leitura era paginada em 50 documentos; vários filtros adicionais eram aplicados somente a essa página. O CSV e indicadores usavam apenas as linhas carregadas. Além disso, o período inicial de importação podia continuar limitando uma consulta histórica por emissão. Não se comprovou ausência de notas no banco pela contagem de uma página.

- Consulta inicial rápida e recente continua com 50 linhas e navegação remota. Alterar um filtro inicia consulta completa do conjunto base em lotes de 200, antes dos filtros derivados. A interface informa progresso, total filtrado e páginas de 50 linhas; navegar nesse resultado não refaz a consulta inteira. Há ação explícita para consultar todos os registros do filtro inicial.
- A leitura de provas, eventos, viagens e paradas também é dividida por até 50 IDs e páginas de 200, removendo tetos silenciosos de 1.000 evidências. Erro, cancelamento ou duplicação detectada entre páginas não é convertido em relatório parcial. Não há `count exact` pesado sobre a projeção relacional. Esta leitura operacional não é snapshot transacional imutável de todo o banco; registros continuam sujeitos às atualizações normais durante a consulta.
- Mês de emissão preenche primeiro/último dia. Ao escolher emissão, remove apenas o período padrão de importação; datas de importação explicitamente diferentes são preservadas e combinadas. Limites de timestamp usam a função de fuso da aplicação; removida a segunda comparação incorreta por dia UTC.
- CSV completo usa todas as linhas filtradas, com CNPJ cliente/fornecedor e CT-e nas colunas correspondentes. Exportação inicial de página permanece identificada como tal. O modo completo não disponibiliza exportação antes de concluir a leitura.
- Tabela compacta com informações principais e links azuis; campos complementares acessíveis por seletor. Texto selecionável e botões de cópia para dados de agendamento, inclusive CNPJs, endereço e fornecedor. Selecionar/copiar texto não abre a ficha da linha. Os campos existentes continuam disponíveis.
- Cliente abre o cadastro exato via `clientId`, lido pelo hook existente com tenant/ator, mesmo fora da primeira página; falha não abre outro cadastro. Mudança de tenant fecha a edição anterior. Carga abre `/loads/:id`. CT-e usa o vínculo canônico `cte_emitted_outbound_id`, número do documento relacionado e rota já existente do monitor. Não inventa CT-e para nota sem vínculo. CNPJ do destinatário da NF tem prioridade sobre fallback cadastral.

## Validação

20 testes em 10 arquivos passaram; o teste da rotina foi repetido (4/4) após conferir também alinhamento e conteúdo das colunas do CSV. Cobertura: leitura SQL real PGlite/RLS de 1.205 notas de julho, excluindo agosto e outro tenant; sete lotes até o último documento; UI consultando/exportando as 1.205 notas com 50 por página; cliente além da primeira página; nota importada antes do período padrão e combinação explícita de datas; links, cópia e cadastro direto; erro posterior sem CSV parcial; aborto, duplicação e mais de 1.000 evidências. Testes de UI usam transporte simulado; fixture SQL é isolada, não replica todo o ambiente produtivo. Sem escritas, emissão fiscal ou alterações em dados reais para testar.

ESLint direcionado passou. Vite final compilou em 28,32 s; artefato público sem mapas ou material secreto reconhecido passou. Typecheck mantém 25 erros anteriores fora do delta, nenhum nos arquivos desta entrega. Orçamento de bundle continua bloqueado pelo App de **554.279 bytes / 541,3 KiB**, idêntico ao já publicado. Não foram alterados budgets/assertions para produzir verde. Quality gate global/homologação autenticada completa permanecem pendentes; testes focados não representam aprovação global do ERP.

## Publicação e retorno

PR, merge e alias servido serão confirmados após publicação. Retorno pelo deployment anterior, sem compensação de dados ou esquema. Não há alteração de contrato SQL/Edge. A publicação será validada por release.json e pelos módulos efetivamente alcançáveis no grafo público; esse smoke estático não é uma gravação com conta real.
