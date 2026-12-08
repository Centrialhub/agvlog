# Release despacho — 2026-12-08

Base: f5f19c4092f0d7a5b21e7fb564ab998e9e48c91a. Mudança exclusivamente frontend em LoadDetail.

O botão de despacho direto dependia de consultas auxiliares de documentos, ficando desativado em erro ou carregamento. A confirmação agora pode abrir sem essa dependência. O refresh obrigatório de carga/itens, validações de motorista/veículo/status, contrato de planejamento, isolamento e RPC de despacho permanecem intactos. Outra criação em andamento ainda bloqueia o botão.

Verificação única solicitada pelo usuário: loadDispatchPreparation.test.ts, 13 testes passaram. Usuário autorizou publicação imediata sem rodada completa. Nenhum dado real, migração, Edge ou emissão fiscal executado como teste. Risco residual: fluxo autenticado da carga específica não reproduzido; correção cobre o bloqueio identificado no código.

Retorno frontend: base acima; sem mudança persistida ou de backend. Confirmar SHA no release.json público após merge.
