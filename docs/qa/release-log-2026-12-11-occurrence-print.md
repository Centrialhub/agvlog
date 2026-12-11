# Release — impressão de ocorrência para o galpão — 2026-12-11

## Identidade e escopo
- Base pública a36e4c29d24090eaba17da98e63a4968c01ab175, build 25fcbcdaa48ff395. Checkout isolado codex/occurrence-print-20261211.
- Usuário solicitou botão no detalhe da ocorrência, documento organizado para conferência do galpão, usando fotografia de exemplo, com apresentação mais bonita, imagem e colinha para o grupo.
- Alteração frontend somente; sem migrations, Edge Functions, mensagens reais, emissão, alteração de baixa, aprovação de reentrega ou dados produtivos como teste.

## Implementação
Botão Imprimir ocorrência fixado no cabeçalho do detalhe, inclusive em registros encerrados. Nova janela aberta sincronamente no clique evita bloqueio de popup após await. Leitura de notas selecionadas por IDs, tenant explícito, RLS existente, timeout de 15s e validação de identidade da resposta. Troca de sessão/empresa/ocorrência interrompe a preparação. Erro de rede ou popup bloqueado mostra instrução e libera nova tentativa.

PDF A4 com cabeçalho azul, referência da ocorrência, situação, carga/romaneio, placa, motorista, destino, abertura/encerramento, relato completo, resolução quando existente, notas/remetentes/destinatários/emissão, produtos separados com quantidades e coluna de conferência. Campos para conferente, ajudante, data/hora, volumes, observações e assinatura. Cabeçalhos e número de páginas repetidos; textos longos e linhas continuam sem truncar. Sem valores de produto inventados (o snapshot do motorista não contém preço confiável). Campos ausentes dizem Não informado, e ausência de detalhamento é explícita. Quantidade por produto só é impressa quando coincide com returned_items; nenhuma repartição heurística de resumo legado.

jsPDF/autotable já existentes, carregados sob demanda. PDF com ação de impressão; leitor permite imprimir ou salvar PDF para encaminhar ao galpão. URL Blob temporária é revogada após 5 minutos. Impressão é exclusivamente leitura e não libera nota nem altera resultado.

## Evidências e limites
- 9 testes em 3 suites passaram: PDF real com dados sintéticos, A4 e relatório de 90 produtos, preservação de relato longo, item/quantidade incoerente rejeitados, botão/transportes, popup bloqueado, erro de leitura, empresa divergente e acesso motorista negados, regressão de listagem/detalhe.
- ESLint focado e git diff --check passaram. Build final registrado abaixo.
- Prévia PDF real renderizada por Poppler e inspecionada: modelo de uma página e páginas 2/5 do documento longo, sem sobreposição de cabeçalho/rodapé; legenda de conferência reduzida para caber. Amostras são sintéticas e não representam ocorrências reais.
- Avisos locais de fontes substitutas do Poppler; imagens revisadas visualmente com fonte legível. Gate completo e smoke autenticado no equipamento do funcionário não executados. Não afirmar que validação pública real já ocorreu.
- Não modifica o sistema separado de folhas de devolução delivery_occurrences / ReturnSheet nem seus snapshots, writers ou status.

## Retorno
Frontend anterior a36e4c29; não há banco a reverter. PDFs já salvos permanecem independentes. Não apagar eventos ou histórico.

## Colinha para o grupo
1. Atualize a página com Ctrl + F5.
2. Entre em Ocorrências → Ocorrências e reentregas.
3. Abra a ocorrência desejada.
4. Clique em Imprimir ocorrência, no topo do painel lateral.
5. Na prévia, imprima ou escolha Salvar como PDF para enviar ao galpão.
6. O conferente preenche os campos de conferência, data e assinatura no documento.
- Build final de produção: passou em 22.76s, com avisos existentes de chunks grandes e comentários de pureza em dependência. Preparação pronta para publicação autorizada pelo usuário.
