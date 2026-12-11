# Rótulos de ocorrências em português — 11/12/2026

Base `459cb77d018b1478bb945b91a860e1b8ebdfef94`. Solicitação: traduzir códigos em inglês nos gráficos, cartões e legendas.

- Dicionário compartilhado passa a reconhecer os códigos de baixa usados pelo aplicativo: `delivered` → Entregue, `returned` → Devolução e `outros` → Outros, além de recusa, entrega não realizada e eventos informativos do motorista.
- Gráficos, legenda, cartões, títulos dos filtros e consumidores existentes reutilizam esse dicionário. Códigos persistidos, filtros, contagens e lista de tipos graváveis não mudam.
- Sem SQL/Edge/permissões, alterações em notas ou registros reais de teste. Retorno por frontend anterior.
- **7 testes existentes passaram**, em duas suítes da tela e texto de ocorrências. ESLint passou; build passou em **48,87 s**. Publicação conforme orientação vigente do usuário de testar e publicar.
