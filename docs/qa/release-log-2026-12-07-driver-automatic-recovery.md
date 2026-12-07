# Recuperação automática de timeout — 07/12/2026

## Identidade e escopo
Base inicial 83d71e6333bdcad8e4b52d3b4d0b1bf2e6cfc07e, combinada com o público 7aa42b4acd3328e9aed4944f8501126f41919300 para preservar a reimpressão publicada pelo PR 67. Checkout isolado em C: autorizado; preservar PRs 63–67 e as filas v1. Candidato frontend, sem SQL, Edge, Auth, RLS, alterações fiscais ou baixa produtiva de teste. Publicar somente após os dez jobs do Quality gate no mesmo candidato e conferir o alias.

## Evidência e contrato
O usuário informou dois pedidos com Tempo esgotado sem confirmação. Conferência somente de leitura encontrou 42 das 45 paradas confirmadas; não se atribui cada registro local a uma nota sem sua identidade no telefone. Uploads recentes observados retornaram 201 e pedidos amostrados já possuem evento; isso não prova a confirmação dos dois pedidos locais reportados.

Depois de cinco falhas, a fila mantinha os bytes, mas apenas a ação manual recuperava um timeout. O worker global e a página de entregas passam a retomar especificamente timeouts reconhecidos, após espera derivada do registro original e preservação de qualquer prazo maior. Não há reset de contadores ou confirmação fictícia. O pedido, hashes, fotos, snapshot e idempotency key são os mesmos; arquivos reconhecidos não são enviados novamente. A decisão é revalidada dentro do single-flight, com a versão atual da fila.

A espera cresce até dois minutos e respeita o cooldown compartilhado do ator. O teto vitalício de 24 operações permanece. Quota, autorização, erro permanente, conflito fiscal e divergência de bytes não ganham recuperação automática por este delta. Falha adicional conserva a fila e agenda novo prazo; o worker remove o pedido somente após ACK válido, inclusive no replay de um comando já confirmado pelo servidor. Troca de tenant/ator e unmount cancelam os timers existentes.

O banner informa envio automático para timeout recuperável; problemas que exigem análise continuam separados e visíveis. A sincronização representa transporte ao servidor, sem exigir presença no cliente ou GPS. Não apagar registros pendentes, não repetir baixas nem fabricar comprovação para limpar a tela.

## Validação e retorno
Testes de transporte cobrem cinco timeouts, espera estável após reload, mesmo UUID e bytes, sexta falha sem ACK, limites/cooldown e negativas de integridade/escopo. A integração com QueryClient executa a retomada sem clique manual; provas com imagens são exercitadas no contrato de submissão com relógio real, e o teste do timer usa nota sem anexo para evitar FileReader sintético preso em fake timers. Assertivas antigas de revisão e troca de ator permanecem.

Formato persistido v1 e contrato SQL não mudam. Retorno ao frontend 7aa42b4a preserva a fila e a reimpressão, mas exige novamente a recuperação manual após timeout. Não limpar armazenamento nem zerar prazo para retornar. Evidências finais de testes, SHA, árvore e alias serão salvas nos artefatos privados.

## Operação
Atualizar o app sem limpar dados e deixá-lo aberto com internet. Os timeouts conhecidos serão retomados em segundo plano, inclusive baixas feitas depois da entrega e fora do cliente. O aviso só desaparece após confirmação do servidor. Fotos antigas e pedidos ainda não confirmados não são descartados.
