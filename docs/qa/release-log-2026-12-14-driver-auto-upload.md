# Release — recuperação automática de uploads transitórios — 2026-12-14

## Escopo autorizado
Usuário pediu forçar automaticamente o envio da baixa que não aparecia. A consulta do cliente citado encontrou registros de notas na carga anterior ainda sem outcome canônico nem comprovante no servidor. Isso não prova ausência de rascunho no telefone e não autoriza inventar ACK ou marcar entrega diretamente. A nota na nova carga ainda não tem viagem atribuída; não misturar tentativas.
Base 85ad18a064424d6e3475df21a28a662f3a87d7d3, build1c1ae872c4a6532e. Worktree isolado codex/driver-auto-upload-recovery-20261214.

## Mudança
Amplia a recuperação automática, antes restrita a timeout, para os erros de upload transitórios já reconhecidos e para a mensagem legada exata sem status/código. Reutiliza o agente/banner existente e a opção retryTimedOut dos leitores para compatibilidade; helper antigo de timeout específico permanece com a semântica anterior.
Um único calculador fornece a elegibilidade e o próximo horário para o executor e o banner: maior entre cooldown persistido, backoff crescente até120s e janela de quota do ator. Continua usando os mesmos UUIDs, arquivos, hashes, ledger, caminhos confirmados, autorização, escopo e contadores. O limite24 não é resetado. Falha permanente, status403/422, data inválida, divergência de hash ou conflito remoto não entra na recuperação automática. Só resposta validada do servidor confirma a entrega e retira a pendência.
Nenhum writer SQL/Edge foi alterado; nenhuma foto foi lida do telefone nem baixa real executada como teste.

## Verificação e limites
102 testes passaram em driverDeliverySubmission e driverDeliverySyncBanner: espera antes do prazo, recuperação automática de erro legado/storage, mesma evidência e UUID, confirmações, reentrada do banner, autorização/conflitos/limites. A expectativa de automaticRetryCount no teste de quota passou de1para2 porque agora ambos os erros transitórios são programados; assertions de bloqueio até o prazo e ausência de uploads foram preservadas.
ESLint focado e diff check passaram. Build de produção em execução; identidade final abaixo.
Sem gate completo, sem controle remoto do aparelho e sem comprovação de recepção da baixa específica do cliente. Reenvio só pode ocorrer quando o app atualizado estiver aberto com conectividade; não há acesso remoto ao IndexedDB do motorista pelo banco.

## Retorno
Frontend anterior85ad18a0 entende os mesmos dados locais; volta a exigir recuperação manual dos erros transitórios sem timeout. Sem migração ou limpeza de fila. Preservar todas as evidências e histórico.
- Build final passou em42.19s, com avisos de chunks grandes e anotações de dependência já existentes. Publicação autorizada pelo usuário; aguardando confirmação do alias.
