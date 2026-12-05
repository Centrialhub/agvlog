# Abertura de canhotos na rastreabilidade — 2026-12-05

Base publicada 2ccb66b6dfce2bd8aa18190b0c9b99c7539d9459; checkout isolado em C: e publicação autorizada. Projeto qcvnsdrbcchaxvawcngk. Estado: candidato em validação; resultados finais, SHA, horários e alias serão registrados no PR e artefato privado.

## Diagnóstico e contrato

O histórico produtivo chama uma implementação antiga de get_operator_pod_history_collections_v1 com quatro argumentos. Não retorna snapshot_at/collection_revision e a assinatura de seis argumentos usada pela tela não existe. A validação estrita rejeita o resultado como incompatível com a sessão. A nota reportada possui um comprovante uploaded, caminho com prefixo correto e objeto privado não vazio, legível sob RLS com ator administrativo e contexto de tenant. Nenhum arquivo ou resultado de entrega é alterado para corrigir o leitor.

Forward incremental restaura o corpo revisado da consulta paginada global presente nas fontes congeladas 20260921190003 e 20260923142757, sem reescrevê-las. Restaura assinatura única de seis argumentos com defaults, snapshot, revisão e limite conjunto. Remove somente a assinatura antiga ambígua, sem CASCADE. Indicadores is_current recebem false quando não há associação atual. Mantém verificação de operador/admin e acesso por tenant/documento, ACL authenticated, search_path vazio e rejeição de revisão obsoleta. O leitor principal e os escritores permanecem intactos. Nenhum dado fiscal, carga, POD, canhoto ou auditoria é removido.

A tela mostra Canhotos e comprovantes com Abrir canhoto. Reutiliza o diálogo privado existente de comprovantes, com URL assinada por cinco minutos, renovação, opção de abrir original, tratamento de falha e vínculo de seleção ao tenant/ator/documento. Usa a política Storage existente e o bucket receipts; não torna arquivos públicos nem amplia permissões. O contexto de tenant acompanha a requisição pelo cliente compartilhado.

## Validação e publicação

Teste SQL real reproduz a implementação produtiva versionada em operator-pod-reader-before.json, comprova a rejeição anterior pelo parser e executa o forward. Confere o contrato estrito, próxima página com snapshot/revisão, ator indevido, tenant diferente e ACL anônima. Frontend integrado com SQL real abre a prévia do arquivo selecionado; somente o transporte de assinatura é simulado. Fixture PostgreSQL nativa em seed descartável de sete usuários confere leitor autenticado, paginação, isolamento e ACL, com rollback integral.

Exigir Quality gate completo no mesmo SHA: validate, oito shards e database-and-e2e. Após sucesso, comparar assinaturas/corpos/ACLs ativos com o snapshot, aplicar somente o forward específico, executar o leitor real da nota reportada e validar o JSON pelo schema da aplicação. Conferir arquivo sob RLS, versões finais e alias Vercel. Sem db push, Edge, emissão fiscal ou baixa real de teste. Fontes anteriores e manifests preservados.

## Retorno

Definições anteriores estão versionadas para revisão. Preferir manter o leitor corrigido ao retornar apenas o frontend, pois a versão anterior já exige esse contrato. Retornar ao leitor antigo reproduz o defeito. Caso necessário, restaurar a função de quatro argumentos antes de retirar a de seis e conferir ACLs sem CASCADE. Nenhum retorno apaga dados; mudança restrita a leitura. O leitor principal continua inalterado. URLs assinadas não são persistidas como links públicos.

## Orientação

Atualize a página, acesse Rastreabilidade de notas, busque a NF e clique na data do canhoto. Em Canhotos e comprovantes, clique em Abrir canhoto. A prévia permite abrir o arquivo original em outra aba.
