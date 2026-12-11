# Release — vínculo do cliente RPC na autorização de reentrega — 2026-12-11

- Base pública: ebdb5daf1eae9878dae039ea4d9fe2aabfe9ff9d, build e663d386fb41787f.
- Correção: useDriverRedeliveryApproval extraía supabase.rpc para uma variável sem preservar this. O SDK tentava ler this.rest e falhava antes de consultar o banco, ocultando Autorizar reentrega. A função agora está explicitamente vinculada ao cliente Supabase, tanto na leitura quanto na confirmação/recuperação.
- Escopo: uma linha de implementação e testes de regressão; nenhuma migração, Auth, RLS, grant, dado, Edge Function ou regra de autorização foi alterada. Owner/admin continuam sendo os únicos autorizadores.
- Reprodução em 2026-12-11 19:34 UTC: mock de RPC passou a exigir o receptor como o SDK real. Antes da correção, o teste de leitura/recuperação falhou (contexto undefined, mesmo erro rest); após bind, três suites/7 testes passaram, incluindo leitura, confirmação, timeout/reenvio idêntico e UI de confirmação humana. O teste do componente de solicitação também exige receptor; sua chamada direta já preservava this.
- ESLint focado: passou. Build de produção: passou em 32.01s; avisos existentes de tamanho de chunks.
- Limites: sem aprovação real de nota como teste, sem gate completo ou smoke autenticado no dispositivo. Os testes usam transporte substituto com validação do receptor; a execução SQL nativa já foi validada e publicada no PR88.
- Retorno: frontend anterior ebdb5daf, conservando solicitações existentes; voltar reintroduz o defeito da autorização. Não apagar pedidos, baixas ou histórico.
- Estado: em publicação por autorização continuada do usuário (fez/testou/publicou). Registro do alias e artefato será acrescentado após confirmação.

