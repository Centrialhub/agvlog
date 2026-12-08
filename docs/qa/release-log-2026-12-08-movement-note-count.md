# Release contagem de notas — 2026-12-08
Base c9895b0b701ab1c2921b96cecfdb3edae14fc4cc. Somente frontend em Mover Cargas.
Contadores de filtro, seleção e resumos por remetente/destinatário/cidade contavam linhas de produtos enquanto os cartões agrupavam notas. Agora usam identidade fiscal por carga; itens manuais independentes são preservados. A seleção continua enviando todos os IDs de produtos da nota, sem alterações em quantidades, pesos, pallets, alocações ou permissões.
14 testes focados passaram, incluindo identidades distintas, produtos da mesma nota e filtro por produto mantendo nota completa. Publicação expedita autorizada no chat. Retorno frontend para base acima. Nenhum SQL/Edge/dado produtivo modificado. Verificar release.json após merge.
