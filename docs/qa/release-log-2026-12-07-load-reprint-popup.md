# Correção da reimpressão de cargas — 07/12/2026

## Identidade e escopo
Base pública 7e92f9bfb7ce01ad180c66fd51b64417b170e286. Checkout isolado codex/load-reprint-popup-20261207 em C:, conforme autorização de trabalho local já concedida nesta conversa. Corrigir Reimprimir página e Reimprimir romaneio da tela de cargas. Sem emissão fiscal, SQL, Edge, serviços ou contas produtivas de teste.

## Falha e correção
As duas ações consultavam cargas e itens antes de window.open. No Chrome isolado, com bloqueio de popups habilitado e dados sintéticos demorando 6,5 segundos, o fluxo anterior não abriu nenhuma janela, mas não comunicava a falha. A reserva da janela agora acontece durante o clique, com indicação de preparação; o mesmo alvo recebe o romaneio e o pedido de impressão depois da consulta. A janela preserva opener nulo, o escape de texto e o renderer original.

Falha de leitura, ausência de notas ou janela fechada não anunciam impressão bem-sucedida. Popup bloqueado produz instrução explícita. A espera tem limite de 30 segundos e cancela as leituras por AbortSignal, inclusive todas as páginas dos itens. O botão indica preparação e fica indisponível durante o pedido. Os filtros de empresa, cargas da página, ordem, paginação integral e totais foram preservados.

## Validação
Chrome real isolado antes: popupOpened=false, uma página. Depois, com a mesma espera: janela de preparação visível, duas páginas, rota sintética renderizada, opener nulo e print chamado. A impressão física foi interceptada; zero consultas produtivas e zero emissões. Evidência local: load-reprint-browser-evidence.json na pasta de visualizações desta conversa. Testes cobrem escape/totais, reserva síncrona, bloqueio de popup, erro, timeout e resposta tardia, janela fechada, relatório vazio e paginação com cancelamento. Checagens locais e CI final serão registradas nas evidências da publicação.

## Retorno e pendências
Retorno frontend para 7e92f9bf. Não há formato persistido novo nem alteração de dados. Gate completo e verificação do alias são necessários antes de declarar publicação. Confirmação da impressora do usuário é uma etapa operacional posterior.
