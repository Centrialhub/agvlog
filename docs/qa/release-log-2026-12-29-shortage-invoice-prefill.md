# Falta de mercadoria por NF e volumes antigos — 2026-12-29

## Contrato e reprodução antes da alteração

Base origin/main `8f9e2813451ef35a9e16726b6e6a8e7ebe3d5dbb`; branch isolada `codex/shortage-invoice-prefill-20261229`, checkout C: previamente autorizado. Coordenador F:/AGVLOG novamente indisponível (MODULE_NOT_FOUND); serviços e checkouts de terceiros preservados.

Nova Falta aceita número da NF como texto livre e não consulta fiscal_documents. O seletor de NF de Ocorrências existe em componente separado. A NF informada na imagem possui invoice_products version1 no banco: a informação necessária está salva, mas não é consumida por esta tela.

Objetivo: buscar automaticamente NF exata, restringindo empresa, tipo inbound e documentos não excluídos; selecionar automaticamente somente resultado único. Número repetido exige escolha explícita por fornecedor, destinatário e carga. Preencher snapshots e referências do cliente/carga, listar produtos estruturados; usuário seleciona somente produtos faltantes e informa quantidade positiva. Não presumir que toda a mercadoria faltou. Sem alteração de entrega, baixa, XML, volume, financeiro ou RPC de escrita.

Mudança de NF/empresa invalida dados vinculados; respostas obsoletas não devem preencher a nova pesquisa. Origem antiga sem produtos detalhados mantém preenchimento manual explícito, sem dividir product_summary por vírgulas.

## Investigação de volume JMacêdo

Os dados da imagem correspondem a uma NF antiga importada de XML em novembro, cujo volume_count está NULL. O cadastro do cliente pode ter nome atualizado, mas a identificação documental foi conferida pelo CNPJ completo do destinatário, data, valor e peso. O snapshot de produtos contém quantidade comercial e não contém qVol. Não converter qCom, paletes ou peso em quantidade fiscal de volumes. Não foi localizado XML na busca inicial em Downloads. Nenhum dado real foi alterado. Importadores já receberam correções de persistência/soma de qVol em 15 e 23/12; esses ajustes não recuperam automaticamente um campo ausente de XML antigo não preservado.

## Validação e estado

Implementado e testado localmente. Issues críticos Supabase: zero, cobertura security/performance/health completa. Consultas produtivas somente leitura, sem tokens ou dados pessoais neste log. Sem migração, emissão fiscal ou criação de ocorrência real para teste.

## Evidências finais

- 56 testes em 15 arquivos passaram; início 2026-12-29 18:03:09 UTC, duração 9,99 s. Suite inclui os testes existentes de faltas/importação/relatórios, seletor de ocorrência e snapshots de produtos.
- Interface real em jsdom: busca automática de NF única, seleção explícita de número repetido, preenchimento de cliente/motorista/carga, somente itens escolhidos, obrigatoriedade e limite da quantidade, ausência de conversão implícita de unidades, reset após salvar, troca de NF/empresa e resposta atrasada descartada. Legado sem itens mantém entrada manual.
- PGlite: três corpos SQL publicados, preservados em `shortage-writer-before-2026-12-29.json`, executados com payload realista de produto selecionado. Conferidos referências da NF/cliente/carga/motorista, valor proporcional, autoria e histórico; nota e carga não modificadas. Documento estrangeiro rejeitado sem persistência. Identidade/roles e tabelas auxiliares são fixtures sintéticas; não é smoke hospedado de Auth/RLS nem teste de concorrência real.
- O writer publicado consultado não inclui o forward de idempotência que existe no repositório. Nenhum SQL foi alterado para reconciliar essa divergência nesta tarefa. Os testes de fonte sobre esse forward não são apresentados como prova de repetição em produção. O bloqueio de clique duplo existente na interface foi preservado.
- ESLint focado: passou. Build Vite final: passou, 28,01 s; scanner de artefatos públicos passou.
- A busca de arquivos encontrou dois XMLs não fiscais em Downloads e zero XMLs nos três ZIPs WhatsApp de outubro/novembro/dezembro examinados. Storage possui somente um objeto XML no bucket receipts; não há arquivo original associado à nota identificado no cadastro. Volume fiscal continua pendente de XML/DANFE; nenhuma quantidade comercial foi gravada como volume.
- Logs locais: `%TEMP%/agv-shortage-release-tests-20261229.log`, `agv-shortage-release-build-20261229.log`, `agv-shortage-release-typecheck-20261229.log`.

## Limites e promoção

O typecheck anterior desta mesma base registra 26 erros fora dos arquivos do delta; verificação final registrada no log local. Orçamento App acima de 500 KiB continua falhando. O gate completo e smoke autenticado do candidato não foram aprovados. Estado: candidato para revisão, não publicado. Nenhuma alteração de volume, entrega, baixa ou valor financeiro de produção foi feita.

Retorno: frontend anterior continua compatível com os mesmos contratos e dados. Publicação e gate serão registrados ao concluir validação. As limitações gerais de typecheck/staging do repositório não são consideradas aprovação da nova alteração.
