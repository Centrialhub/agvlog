# Release: volumes fiscais, cidade e identificação da carga no romaneio

Base a355b2b6c4f17f2603a68bbde8f44d94b7844dea. Checkout C: isolado autorizado, Centrialhub/agvlog, alvo agvlogistica.vercel.app / qcvnsdrbcchaxvawcngk. Preservados rascunhos independentes e frentes congeladas.

## Causa e mudança

O agrupador de produtos por NF somava pallet_count para a coluna Volumes. Agora usa fiscal_documents.volume_count uma vez por identidade de documento/carga. O snapshot SQL e a leitura da roteirização passam a transportar esse campo. Ausência não vira um palete, zero ou soma de quantidades comerciais: a linha mostra Não inf., os totais são explicitamente parciais e há aviso das notas sem valor. Na carga 20261002, 33 documentos estavam sem volume fiscal salvo. Os XMLs originais não foram encontrados na busca local de arquivos XML em Downloads; foi solicitada a localização ao usuário. Nenhum número foi estimado ou gravado em notas existentes.

As três criações pela Ingestão e a construção existente da reimportação passam a persistir totalVolume, já extraído da soma de transp/vol/qVol do XML. Nenhum fluxo de limpeza/reimportação foi executado ou alterado para remover dados. Recuperar valores de notas antigas depende dos XMLs/dados originais; esta publicação não afirma ter preenchido os 33 valores ausentes.

Exemplo real consultado: NF 322339 veio com recipient_city=ESPLANADA - Janauba - MG e recipient_neighborhood=ESPLANADA. A apresentação remove UF repetida e prefixo que coincide explicitamente com o bairro, agrupando Janauba/Janaúba e mantendo Esplanada em Bairro. Não adivinha cidade quando só há bairro, não altera cadastro, XML, frete ou geocódigo. São João del-Rei permanece intacto.

Impressões por carga, lote e roteirização carregam load_number no subtítulo; a impressão do motorista também mantém a identificação. Carga 1 de N continua sendo apenas posição no lote. Quebra por carga e fluxo entre cidades são preservados.

## Verificação

- Testes focados: renderer, agrupamento, RPC de snapshot nativo PGlite com RLS, cancelamento/timeout, identidade/escape, ingestão e fluxo XML qVol → NF única → HTML. Cenário de 3.000 itens soma peso/paletes, mas imprime 47 volumes fiscais uma única vez; cross-tenant, anon, repetição e lista vazia verificados.
- ESLint e diff check passaram. Build inicial passou em 24,95 s; build final e alias a confirmar. Typecheck global conserva erros preexistentes; não é gate global aprovado.
- Migration criada pelo CLI, alinhada à versão MCP 20261215112847_romaneio_fiscal_volumes.sql. Apenas substitui leitor SECURITY INVOKER get_load_romaneio_items_v1(uuid,uuid[]) com campo JSON adicional opcional. Auth/tenant, papel, limites, RLS, agrupamento e ACL anteriores preservados. Hash pg_get_functiondef anterior 3e1714cab986146b0aaf071040477748d439332e162c5a6848cc73e3b6936ccf; novo 4c1cbec28287402745809210548e4f77340f21a55f123ab1cdf272813a1af94b. Authenticated pode executar/ler volume_count; anon não pode executar. Sem DML em notas/cargas ou emissão fiscal de teste.
- get_issues crítico: cobertura segurança/performance/saúde completa, sem críticos antes da aplicação. Não houve gravação de teste com usuários reais, staging integral, impressão física nem smoke autenticado; não é aprovação de CI global.

## Retorno

Restaurar frontend base. Campo adicional no leitor é compatível com clientes anteriores. Preferir manter correção de volumes; caso necessário, retorno SQL específico pelo corpo anterior de get_load_romaneio_items_v1 preservado na migration 20261208161410, sem alterar migrations já aplicadas. Não apagar volume_count salvo pelas novas importações.
