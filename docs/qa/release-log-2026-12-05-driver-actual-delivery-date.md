# Data real da entrega — 2026-12-05

## Identidade e estado

Base publicada: d19c2fe0ce51d8b610b1d8aa2537c41b463ef5e6. Checkout isolado em C:, publicação autorizada pelo usuário. Projeto alvo qcvnsdrbcchaxvawcngk. Candidato em preparação; SHA, Quality gate, aplicação e alias serão registrados nas evidências finais do PR. Nenhuma emissão fiscal ou baixa real de teste autorizada.

## Problema e contrato

Uma entrega realizada dias antes aparecia com a data da baixa. O formulário de entrega total/parcial passa a pedir Data da entrega, com hoje como padrão no calendário America/Sao_Paulo, aceitando datas anteriores e rejeitando datas inválidas/futuras. O pedido congelado, a fila offline e as repetições carregam a mesma data. Registros anteriores e payloads legados sem data mantêm seu comportamento.

O forward incremental altera somente o núcleo já protegido pela trava fiscal e o capturador do histórico. Assinaturas, ACLs, autenticação, isolamento, CAS, trava fiscal, validação de itens e evidência opcional permanecem. A data efetiva é representada por meia-noite em America/Sao_Paulo com precisão explicitamente marcada como dia; não é uma hora de entrega informada. Proof received_at, fiscal_documents.delivery_meta.delivered_at e o histórico canônico recebem a data efetiva. dispatch_events.event_at, created_at, auditoria e delivery_recorded_at continuam marcando o lançamento no servidor. O histórico do motorista distingue Data da entrega de Lançado em. A listagem administrativa de canhotos mostra o dia sem inventar uma hora precisa.

Metadados do servidor são acrescentados após a comparação de repetição, preservando a identidade do pedido. Resultados previamente confirmados não são reescritos. Guardas diferidas são executadas nos testes. A sincronização existente de canhotos usa received_at e não precisa mudar. Sem novas colunas, Edge Functions, permissões ou configuração de Auth.

## Validação

- SQL real em PGlite: entrega total/parcial retroativa, comprovante, nota e histórico; auditoria atual; repetição e conflito; datas inválidas/futuras; ator indevido; CAS; compatibilidade legada e ACLs.
- Frontend: fronteira UTC/São Paulo, calendário, fila offline imutável e replay; acessibilidade existente.
- Fixture PostgreSQL nativa em seed descartável de sete usuários: gateway autenticado com snapshot fiscal, entrega parcial/total retroativa, repetição, ausência de foto/GPS/chegada, guardas diferidas e rollback integral.
- Quality gate completo obrigatório no mesmo SHA antes da promoção: validate, oito shards unit-tests e database-and-e2e. Evidências finais no PR e artefato privado.

## Publicação e retorno

Conferir definições anteriores e ACLs versionadas em delivery-date-previous-functions.json e delivery-date-capture-previous-function.json. Aplicar somente 20261205104415_driver_actual_delivery_date.sql após os gates; confirmar hashes e contratos. Depois promover frontend e verificar release.json do alias público e backend esperado. Sem db push ou alteração de dados reais para teste.

Retorno preferencial: frontend anterior, mantendo o forward compatível com clientes antigos e datas já persistidas. As definições anteriores permitem retorno do escritor e capturador em conjunto, sem apagar dados; porém novas baixas perderiam o suporte à data informada. Não reescrever histórico como rollback. Manifests e forwards anteriores preservados. Leitores antigos aceitam os metadados adicionais e timestamps ISO existentes.

## Orientação operacional

Na baixa, ajuste Data da entrega para o dia em que a mercadoria foi entregue, preencha o recebedor e confirme. Exemplo: entrega em 01/12 lançada em 05/12 continua com entrega em 01/12 e lançamento auditado em 05/12. A alteração vale para novas baixas; não inventa datas para eventos já gravados.

A sincronização de canhotos mantém captured_at no relógio de registro do servidor, com captured_at_source=server_registration explicitamente marcado. Não confundir esse fallback com horário físico da fotografia ou com o dia retroativo da entrega.
