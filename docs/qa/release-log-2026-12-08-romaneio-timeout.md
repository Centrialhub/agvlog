# Release romaneio — 2026-12-08
Base eece4810197bda5b490d3bb2664a9ce02e84d62f. Frontend somente.
Timeout de 30s reproduzido na tela de cargas. Consulta anterior expandia documento fiscal por produto. Nova leitura busca itens sem join e hidrata documentos únicos em lotes de 100, com tenant e RLS existentes, paginação completa e cancelamento. Documento indisponível falha sem imprimir relatório parcial. Totais e agrupamento preservados.
14 testes focados passaram, incluindo 1000 produtos da mesma nota hidratada uma vez, paginação, falha parcial e timeout. Publicação expedita autorizada pelo usuário; sem gate completo final. Nenhuma mudança SQL/Edge ou emissão fiscal. Retorno frontend para base acima. Conferir alias e fluxo de reimpressão após publicação.
