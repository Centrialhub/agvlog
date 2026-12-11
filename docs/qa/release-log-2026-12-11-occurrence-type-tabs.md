# Abas por categoria de ocorrência — 11/12/2026

Base `d4a3682239c3756789cd853a6e33183447a6ba5f`. Usuário pediu separação dos tipos no detalhamento para localizar ocorrências sem percorrer baixas comuns.

- Abas: **Ocorrências** (padrão, exclui baixas comuns), **Reentregas**, **Devoluções e recusas**, **Avarias**, **Faltas e divergências**, **Boletos e descontos**, **Outras**, **Entregues** e **Todas**.
- Classificação por código persistido e subtipo imutável de reentrega. Nomes personalizados não mudam significado de baixas; ficam em Outras. Tipo desconhecido também fica visível em Outras.
- Filtra somente após o reader existente concluir todas as páginas da consulta. Contagens acompanham filtros ativos e não fingem zero durante erro/carregamento. Troca reinicia paginação e limpa o filtro específico de tipo para não criar interseção contraditória. Tabela/exportação refletem a categoria; métricas gerais permanecem no escopo existente.
- Abas quebram linha em telas menores e suportam setas/Home/End, foco e seleção acessíveis. Links do sino continuam abrindo a ocorrência exata independentemente da aba.
- **20 testes passaram**, três suítes: classificação, tela de ocorrências (incluindo falhas, link direto, troca de abas/teclado e contagens indisponíveis) e paginação. Fixture usa ResizeObserver sintético porque JSDOM não faz layout dos gráficos; não é teste de gráfico. ESLint e diff check passaram; build passou em **45,09 s**.
- Sem SQL, Edge Functions, permissões ou alteração de ocorrências reais. Retorno é frontend anterior. Publicação conforme orientação vigente do usuário de testar e publicar; identidade do alias será registrada ao concluir.
