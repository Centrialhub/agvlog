# Carga atual automática — 11/12/2026

Base `2ee15aba27be674faf868b9de9ef4b7817c03d3a`. Usuário pediu o seletor de Entregas sempre iniciando na carga atual; histórico continua acessível por seleção explícita.

- A viagem padrão em andamento passa a priorizar a atribuição mais recente (`created_at`), com início e ID apenas como desempate. Iniciar uma pendência antiga mais tarde não substitui a atribuição atual. Mantida prioridade de viagens em andamento sobre as ainda não iniciadas; concluídas/canceladas não são padrão.
- Seletor mostra **Carga atual · número** ao entrar sem `?trip`; opção **Carga atual (automático)** permite voltar após consulta manual. Escolhas explícitas e links de carga permanecem respeitados. Troca não muda status ou outbox e não remove outros parâmetros da URL.
- **66 testes passaram**: contrato da viagem, seletor e tela de entregas. Regressão reproduz a ordem antiga de inícios invertidos e confirma a atribuição mais recente independentemente da ordem das linhas. ESLint e diff check passaram. Build passou em **49,98 s**.
- Sem banco/Edge/permissões novas; não houve baixa de nota real. Retorno é frontend anterior. Publicação autorizada pela orientação vigente de testar e publicar; SHA final será confirmado no alias.
