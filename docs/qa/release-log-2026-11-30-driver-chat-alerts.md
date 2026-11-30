# Log de release — chat direcionado e aviso no canto — 2026-11-30

## Identidade e estado

Responsável: Codex. Base publicada 5d1bc2abd3ca05d734702921179a7f157368f7da; checkout isolado C:/Users/Budinha Yamaguti/Downloads/AGV CHAT AVISO, autorizado pelo usuário. Alvo AGVLog / qcvnsdrbcchaxvawcngk. Estado candidato; promoção depende do Quality gate integral no SHA fechado. SHA, PR, horários UTC e observações finais serão anexados ao PR e à evidência externa, preservando o candidato ensaiado.

## Hipótese, risco e contrato

O chat geral publicado não tinha destinatário individual nem aviso global. Reutilizar exclusivamente o pacote preparado de conversas por atendente, sem incorporar canhotos, produtos, cargas ou outros arquivos da branch anterior. Adicionar aviso não modal no canto do AppLayout, com resposta rápida pelo writer existente e bip Web Audio. Só a caixa do usuário autenticado alimenta o aviso; sem broadcast entre atendentes. Histórico geral separado de conversas privadas. Novos envios mantêm CAS/revisão, idempotência, validação do ator e recuperação do pedido exato. Cada conversa mantém seu rascunho e outbox.

Avisos processam somente novos últimos itens de cada conversa, com deduplicação por ID, sem apitar por todo o histórico ao entrar. O som é liberado por interação do usuário; há botão Ativar som e opção de silenciar. Falha ou bloqueio de áudio não interrompe o aviso visual. Layout precisa estar aberto; não é push com navegador fechado. Realtime usa filtro do atendente e RLS de participantes, com atualização periódica de segurança. Inscrições têm identidade única para a caixa global, tela e janela rápida coexistirem. Troca de empresa, usuário, papel e epoch de notificação desmonta avisos e áudio. Erro da consulta oculta conteúdo privado.

## Estado anterior e retorno

Migration nova 20261130130755_driver_agent_chat_alerts.sql reutiliza SQL previamente preparado, com preflight da fonte viva edaf730a269b55907d93802751765a54. Adiciona agent_user_id, índices, política restritiva, RPCs por participante e publicação Realtime somente da tabela de mensagens, sem ampliar grants de clientes. Não publica Edge. Nenhuma mensagem real enviada como teste.

Backend anterior mantém as conversas gerais. O retorno compatível está em agent-chat-compatible-rollback.sql: conserva recuperação de pedidos já confirmados e impede novos envios, sem expor mensagens privadas no histórico geral. Os snapshots de funções e contrato têm hashes ensaiados em PGlite. Manter coluna e restrição de privacidade após qualquer retorno de frontend; não remover a coluna com histórico existente. Frontend anterior promovível: 5d1bc2ab.

## Validação

- Typecheck e 35 testes focados do pacote de chat passaram: ida/volta, separação de atendentes, tenant/ator, paginação, CAS obsoleto, pedido repetido, destinatário inativo, recuperação e retorno compatível; SQL real em PGlite, fixture parcial explicitamente declarada.
- Cinco testes novos de janela e som passaram: aviso novo, deduplicação, resposta rápida, histórico sem som, falha de consulta, troca de escopo, duas notas de áudio, mute e indisponibilidade do navegador.
- PostgreSQL nativo usa driver_agent_chat_contract.sql exclusivamente nos sete usuários sintéticos .invalid, sempre rollback. Confere ida/volta, outro atendente negado, RLS, revisão, replay, Realtime e retorno compatível.
- E2E driver-agent-chat.spec.ts usa dois navegadores no banco descartável loopback: escolha do atendente, troca ao vivo, privacidade entre atendentes, rascunhos separados, aviso enquanto usuário trabalha em Cargas e resposta pela janela do canto. Sem dados ou mensagens reais.
- Antes de promover: validate, oito shards unit-tests e database-and-e2e integral; depois preflight live, migração específica, contrato de catálogo/ACL/RLS, frontend e alias release.json.
- Limite de produção: não fabricar mensagens reais para smoke. Registrar se houver sessão autenticada disponível para inspeção visual, sem alegar um envio real que não ocorreu.

## Decisão e observação

Aguardar gate completo. Gatilhos de retorno: vazamento entre participantes, duplicação de mensagens, erro persistente de contexto ou falha de consulta da caixa. Avisos anteriores, funções fiscais, 26 forwards/manifests e mudanças publicadas de canhoto/produtos permanecem preservados. Sem nova infraestrutura ou dependência de IA.

Infraestrutura CI: o build inicial ultrapassou 500 KiB; notificações passaram a lazy chunk e build local ficou dentro do limite. O run 46427725125 aprovou validate, oito shards e SQL nativo, mas duas tentativas falharam no download das fontes do Chromium em mirrors.edge.kernel.org (IPv4 timeout e IPv6 indisponível), antes dos E2E. Troca estrita da lista do apt por azure.archive.ubuntu.com e archive.ubuntu.com; ambos responderam 200 ao InRelease. TLS e verificação de assinaturas permanecem habilitados. Repetir gate integral no novo SHA, sem remover ou ignorar testes.
