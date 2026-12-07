# Retomada de comprovantes após quota temporária — 07/12/2026

## Identidade e autorização
Base combinada 24f2a8b66605267ee166f8c3d2efd0697008b9ac (PRs #63 e #64 preservados). Usuário autorizou nesta conversa checkout isolado em C: porque o guard F:/AGVLOG não existe neste host. Escopo: recuperar os seis envios sem confirmação reportados em prints; preservar bytes, UUID, permissões, auditoria e limites. Checkout codex/driver-upload-quota-recovery-20261207. Publicação somente após gate completo no candidato e reconciliação de base.

## Diagnóstico e delta
Logs somente de leitura do projeto qcvnsdrbcchaxvawcngk registraram cinco POST secure-upload HTTP 429 entre 17:04:26Z e 17:04:56Z, além de uploads 201. Não se atribui cada requisição individual ao telefone sem correlação. Os prints mostram seis registros sem ACK com erro genérico; a política publicada excluía 429 da retomada explícita, e apagava nextAttemptAt ao atingir cinco falhas. A quota do gateway é dez uploads por ator por 60 segundos; não foi alterada.

A correção preserva o cooldown de 429 mesmo em estado terminal e permite nova tentativa explícita após o prazo, usando os mesmos arquivos, hashes e pedido. Para registros legados sem prazo, exige data válida da atenção e espera mínima de 60 segundos. Retry-After maior é preservado nos novos erros. A fila de entregas do mesmo ator para durante a espera de quota, inclusive após nova recusa, evitando esgotar os demais pedidos. Erro 429 novo explica a espera. Não há retry ilimitado, reset de contadores, descarte de arquivos, confirmação fictícia ou mudança em SQL/Edge/Auth/RLS.

## Validação
Dois testes reproduziram a falha antes da correção. A bateria focada inclui retomada de 429 legado, espera compartilhada na fila, Retry-After de três minutos, limite vitalício de 24 operações, erro desconhecido, integridade, autorização e repetição explícita. 115 testes focados passaram em cinco arquivos; os dois cenários que falharam antes passaram após a correção. CI final será registrado abaixo. Não foram feitas baixas produtivas nem uploads reais de teste.

## Retorno e operação
Retorno de frontend: aab34d6a, conservando registros e fotos no formato v1. O leitor anterior pode voltar a exigir conferência em 429. Não limpar IndexedDB nem contadores. Após publicação: atualizar o app sem limpar dados, aguardar o cooldown indicado e tocar Sincronizar agora; só ACK válido encerra a pendência. Conferência do envio no telefone permanece necessária.

## Evidências finais
Pendente gate hospedado completo, SHA de merge, identificação do alias e confirmação operacional no celular.
