# Romaneio: identidade das entregas e volumes XML — 2026-12-23

## Evidência e escopo
As imagens mostram filiais de mesmo nome em Araçuaí, mas o contador usa Set(destinatario). Dados consultados confirmaram filiais com CNPJ e cadastro distintos sob o mesmo nome; portanto contar só o texto do nome subestima entregas. O romaneio antigo da carga 1025 foi apresentado pelo usuário, mas essa carga já estava cancelada e vazia quando consultada; não foi recriada nem alterada.

A nota de valor 145.940,02 e peso 13.411,16 foi localizada univocamente como NF 466696. A DANFE enviada mostra QUANTIDADE 01964 e os produtos preservados somam 1.964 CX. O cadastro tinha 36 volumes. Correção pontual executada com lock, guarda de estado, ensaio com rollback, comparação da linha inteira e auditoria correct_invoice_volume. Após commit: volume_count=1964, pallet_count=17, weight_kg=13411.16; demais campos da nota preservados. Não se aplicou soma comercial ou estimativa por peso como regra genérica, nem atualização em massa de notas.

## Código e contrato
- Contagem compartilhada do romaneio usa CNPJ completo do destinatário + bairro/local informado; na ausência, cadastro do cliente; fallback textual normalizado + bairro para documentos sem identidade forte. Filiais diferentes não se fundem pelo mesmo nome, e notas de fornecedores diferentes para o mesmo destinatário/local contam uma entrega.
- Leitura existente get_load_romaneio_items_v1 passa a incluir recipient_cnpj/client_id. Modo invoker, ACL, RLS, tenant e agrupamento por NF permanecem. Campos adicionais são opcionais no cliente para retorno compatível. Roteirização e agrupamento de importação propagam a mesma identidade.
- O importador XML de carga lia apenas o primeiro qVol e peso. Agora reutiliza o extrator fiscal já utilizado na ingestão para somar todos os grupos transp/vol. O caso sintético 36+1928 reproduz o defeito e retorna1964 em ambos. Essa falha do importador existe, mas o XML original da NF466696 não está disponível para afirmar que foi a origem de seu cadastro. Nenhuma regra específica de fornecedor ou conversão de qCom em qVol foi introduzida.

## Banco
Forward 20261223201039_romaneio_recipient_delivery_identity.sql aplicado por MCP após teste nativo e comparação do corpo publicado. Hash de prosrc normalizado: ec1f0fee16378596772bb3dac7c4f347 → 8cfe343e52effc88f1a0d2543c415371. ACL antes/depois: postgres e authenticated EXECUTE; invoker preservado. Fonte anterior congelada em romaneio-recipient-reader-before-2026-12-23.sql. Sem novas tabelas, RLS, grants, writers, Edge ou emissão fiscal.

## Validação
- 22 testes em 6 arquivos focados passaram; 36 regressões adicionais de importação/roteirização/parser passaram (58 testes distintos).
- RPC executada em PGlite sob authenticated/RLS: campos, totais físicos e valor preservados; repetição, vazio, tenant estrangeiro e anon verificados. Fixture sintética com 3.000 itens.
- 5 Chromium/PDF passaram: alinhamento das nove colunas/totais e paginação entre cargas preservados.
- ESLint: zero erros. Build passou em 29,45 s.
- Typecheck completo mantém 25 erros de baseline fora dos arquivos alterados. Não é quality gate global verde; CI completo/staging autenticado não executados.
- Supabase issues críticos antes/depois: nenhum; cobertura security/performance/health completa. Não é declaração de ausência de avisos de menor severidade.

## Coordenação, retorno e limites
Base origin/main 982ab231; branch isolada codex/romaneio-delivery-identity-20261223. Autorização de continuidade no checkout acessível; F indisponível. Stage explícito do delta, preservando arquivos não relacionados. Retorno de frontend é compatível com leitor antigo (campos opcionais); reversão SQL somente com novo forward e guarda de hash atual usando fonte anterior congelada. Não desfazer a correção documental para 36 sem nova evidência revisada. Alteração não reconcilia automaticamente o volume fiscal de todas as notas antigas sem fonte documental.

## Publicação
Pendente de confirmação do SHA e dos artefatos no alias público.
