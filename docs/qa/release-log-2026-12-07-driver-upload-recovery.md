# Recuperação explícita de upload móvel — 07/12/2026

## Identidade e estado
Base pública 97d9b2ed586a1b3764582f2115ce8881ffbc8e49, build d854bb492a6ce827, backend qcvnsdrbcchaxvawcngk. Checkout isolado em C: autorizado. Candidato frontend; promoção exige os dez jobs do Quality gate no mesmo SHA e conferência do alias. Banco, Edge Functions, Auth, RLS, política de canhoto individual e emissão fiscal permanecem no contrato publicado.

## Defeito reproduzido e mudança
Print do aplicativo atualizado mostra um pedido com três arquivos, cinco falhas de upload e “Tempo esgotado sem confirmação”. O worker descarta da recuperação toda atenção de upload; o botão Sincronizar agora só recuperava conflitos de estado. Assim, nem uma conexão posterior boa podia reenviar o pedido. Não é uma trava de GPS ou de horário da entrega.

O botão passa a recuperar explicitamente falhas reconhecidas de transporte, mantendo UUID, bytes, hashes, ledger, contadores, cooldown e limite vitalício de 24 operações. O worker automático não ganha repetição ilimitada. Uma nova falha encerra a tentativa e preserva o registro. Arquivos já reconhecidos não são reenviados; os restantes são novamente conferidos por hash antes do transporte. Autorização, quota, rejeições permanentes, conflito fiscal e integridade não são contornados. Interrupção da recuperação mantém o diagnóstico para retomada explícita. Somente ACK válido remove o pedido.

O upload de evidências recebe até 60 segundos em segundo plano, em vez de abortar aos 20 segundos. A confirmação de baixa continua limitada a 20 segundos. A foto original é preservada; não há recompressão destrutiva, baixa fictícia, troca automática para correção ou reutilização de foto entre notas. Uma nota já finalizada deve ser corrigida pelo fluxo auditado, nunca transformada silenciosamente em uma segunda baixa.

## Validação e retorno
Testes reproduzem cinco timeouts, retomada do mesmo pedido, falha adicional sem ACK, preservação de limites, validação dos bytes e interrupção após upload do original. Teste do transporte real de frontend confirma upload lento após 25 segundos e aborto aos 60. Teste da tela verifica a recuperação explícita pelo botão. Gate completo, typecheck e baseline estrutural exigidos. Sem dados produtivos alterados em testes.

Retorno frontend: árvore pública 97d9b2ed. Formato persistido v1 e campos originais preservados; atenção de upload pode permanecer em um registro queued interrompido. O leitor anterior continua mantendo a fila sem ACK e sem apagá-la, mas volta a bloquear a recuperação. Não apagar dados locais ou zerar contadores para retornar. Evidência final de CI, SHA, árvore e alias será registrada junto dos artefatos privados de release.

## Operação
Atualizar o app sem limpar dados. Em Mais → Sincronização pendente, tocar Sincronizar agora e manter o app aberto durante o envio. O pedido e a foto salvos serão reaproveitados; só a confirmação do servidor encerra a pendência. Conferência no celular e confirmação do envio reportado permanecem necessárias após publicação.
