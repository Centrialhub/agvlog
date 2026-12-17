# Log de release — aviso de atualização no administrativo — 2026-12-17

## Identidade, reprodução e escopo

- Branch `codex/admin-update-banner-20261217`, base pública `3a925510d269c3cfbf5e6cea602346caf9dd9896`.
- Usuário relatou bloqueio de edição em foto com os textos anteriores ao release #122: botão Salvar e aviso de bloqueio geral. Alias oficial consultado e confirmado no SHA #122, build `b78c21562ed29875`, backend `https://qcvnsdrbcchaxvawcngk.supabase.co`.
- Diagnóstico: a tela fotografada não contém o bundle novo; o bootstrap anuncia worker instalado, mas somente o layout motorista consumia esse aviso. Não se presume que toda pendência real da carga esteja resolvida só pela atualização.
- Inclusão estreita no layout administrativo de aviso com Atualizar sistema. Consulta worker já em espera no mount (inclui evento perdido antes do layout), eventos novos, retorno à aba e verificação a cada minuto enquanto visível. Offline não bloqueia o trabalho. Listeners e timer removidos no unmount.
- Não altera SW, precache, Auth, controllerchange, RPC, permissões ou filas. Ativação somente após clique; informa salvar edições nas abas antes da recarga existente do bootstrap. Não limpa cookies, storage ou confirma pedidos reais.
- Publicação explicitamente autorizada pelo usuário nesta sequência; coordenador F: indisponível já comunicado. Checkout C: isolado, nenhuma frente/revisor tocada.

## Verificação e limites

- Oito testes / dois arquivos aprovados, 2026-12-17 19:35 UTC: evento anterior ao mount, confirmação manual, preservação de dados pendentes, update posterior, cleanup, falha offline, retry de postMessage e recuperação existente de navegação/controllerchange.
- ESLint dos três arquivos de código/teste e diff --check aprovados.
- Build Vite aprovado em 34,18 s, com avisos preexistentes de tamanho de chunks.
- Typecheck global tinha 25 erros preexistentes fora deste delta no release anterior; não reexecutado nem declarado verde neste ajuste de apresentação. Gate hospedado completo e smoke autenticado produtivo não declarados aprovados.
- Sem backend, migration, Edge, emissão fiscal ou DML produtiva. Rollback deste delta remove somente aviso/import no layout; leitores v2 e pedidos do release #122 devem permanecer (não retornar ao bundle v1 com pendências v2).
- O aviso novo também exige recarregar a aba antiga uma primeira vez para chegar ao navegador; não promete atualização remota de uma aba já executando código antigo. Orientação imediata: salvar rascunhos, fechar abas AGVLog e reabrir, sem limpar dados.

## Publicação

Verificar SHA de merge em release.json, origem Supabase e bundle do layout no alias final. Registrar evidência posterior localmente sem gerar deploy adicional apenas de documentação.
