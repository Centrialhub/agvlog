# Navegação de ocorrências — 11/12/2026

Base: `ca0904e721b6cf73be6102bfe5157128674b188a` (reentregas publicadas). Usuário solicitou corrigir o nome e reunir falta de mercadoria e devolução de paletes em Ocorrências, com orientação vigente de testar e publicar.

- Nova seção **Ocorrências**, com **Ocorrências e reentregas** (`/events`), **Falta de mercadoria** (`/merchandise-shortages`) e **Devolução de paletes** (`/pallet-returns`). A seção anterior passa a **Rastreamento**.
- Busca aceita também o nome anterior “eventos operacionais” e “reentrega”. Breadcrumbs reutilizam os mesmos nomes. Ajuda atualizada para o caminho correto.
- Rotas, permissões e operações de negócio preservadas. Sem alterações SQL, Edge Functions, registros ou configurações de veículos.
- Validação: suíte existente `sidebarNavigation.test.tsx`, **6/6 passaram**. Inclui seleção da seção ativa, busca, rotas sem duplicação, menu recolhido e permissões existentes. Build em acompanhamento.
- Retorno: frontend anterior restaura a organização antiga sem migração ou compensação de dados. Publicação e verificação do SHA público serão registradas após conclusão.
