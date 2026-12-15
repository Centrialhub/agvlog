# Release: roteiro opcional no final da carga

Base 9345076d3885771bec0f73330aad1093a4a8d9d2, Centrialhub/agvlog. Continuação autorizada no checkout C: isolado; alvo agvlogistica.vercel.app, backend qcvnsdrbcchaxvawcngk. Rascunhos separados e frentes congeladas preservados.

O bloco Paradas / Roteiro estava antes das notas fiscais, ocupando a tela mesmo sem uso pela operação. Ele passa para o fim da aba geral, depois das notas e de Salvar Cabeçalho, recolhido em Paradas / Roteiro — consulta opcional. O usuário pode expandir a consulta quando necessário. Sem exclusão, ordenação de paradas, alteração de banco, despacho, motorista, permissões ou consultas.

Mudança apenas de apresentação, reversível. Sete testes existentes do cabeçalho/agregado passaram; ESLint e diff check passaram; build passou em 39,76 s. Sem teste novo para mera mudança de ordem. Alias a confirmar. Não é gate global/staging/E2E nem ensaio em contas reais. Retorno: restaurar frontend base; nenhum schema ou dado a reverter.
