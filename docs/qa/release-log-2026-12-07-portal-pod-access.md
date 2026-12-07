# Visualização e download de canhotos do cliente — 07/12/2026

## Identidade e estado
Base pública 24f2a8b66605267ee166f8c3d2efd0697008b9ac; backend qcvnsdrbcchaxvawcngk. Checkout isolado autorizado em C:. Preparação, dependente dos dez jobs do Quality gate e da conferência do alias final. Sem baixas de entrega, emissão fiscal ou mensagens reais como testes.

## Causa e contrato
O portal autoriza documentos pelo CNPJ matriculado. O signer v76 autoriza os metadados, mas seu writer de auditoria legado exige os vínculos antigos de client_portal_access e comparação literal de CNPJ. Logs de produção mostram access_denied na auditoria de acessos já autorizados, seguido de HTTP 500. Leituras confirmaram arquivos JPEG existentes para as notas reportadas; não é ausência do canhoto.

Nova API log_client_pod_access_v1 usa auth.uid, contexto ativo e o mesmo portal_user_can_download_fiscal_document utilizado pelos metadados. Deriva o documento do POD e limita a origem a visualização/download. Não recebe ator ou documento arbitrário, não amplia client_portal_access e não publica o Storage. A API legada service-only é preservada. A auditoria continua obrigatória e revalida o acesso antes de entregar a URL; falha mantém resposta sem URL.

O signer mantém JWT obrigatório, valida tenant, consulta metadados com JWT do cliente e usa serviço somente para consultar/signar o arquivo já autorizado. A auditoria passa pelo JWT do usuário. Remove argumento de erro incompatível do writer antigo. Info do arquivo determina extensão; visualização mantém URL inline e download usa attachment com nome canhoto e extensão adequada. URLs duram cinco minutos. Desktop e celular recebem Visualizar canhoto e Baixar, com a mesma permissão; registros sem arquivo continuam pendentes.

## Reconciliação e retorno
Bundle v76 ezbr 07f1f1928e11cdde0efa8b924ab4539fa3c9c861539809b903076e98207a71cf recuperado integralmente em artefato privado fora de cache ignorado. Todos os quatro arquivos coincidem com a base publicada antes do delta; apenas o entrypoint muda. Hashes anteriores/candidatos em portal-pod-edge-reconciliation.json. Imports, cors e active-tenant preservados, sem deploy em lote. O novo manifesto SQL preserva o manifesto do release anterior.

Ordem: SQL específico, ACL/contratos, somente get-client-pod-signed-url com seu bundle completo, frontend. Retorno compatível mantém a API nova e a auditoria, e pode remover a interface de preview. Restaurar o signer v76 reintroduz o bloqueio conhecido do CNPJ; não é retorno funcional. Não apagar provas ou registros de auditoria para retornar. Nenhuma migração histórica foi reescrita e nenhum db push é autorizado.

## Validação e limites

Dois ensaios pararam em prepared_files, antes da restauração e do SQL candidato. O CI ganha somente uma chamada read-only ao verificador já existente antes do wrapper de restore, para mostrar sua razão de recusa sem exportar SQL privado. Nenhuma validação, allowlist, hash ou assertion é reduzida para ultrapassar essa falha.

O diagnóstico identificou Invalid local CLI metadata size. O CLI 2.116.0 instalado contém SUPABASE_NO_UPDATE_NOTIFIER e o cache cli-latest; sua documentação registra cache vazio quando a consulta opcional de nova versão falha. O job passa a desativar somente essa notificação em todos os comandos, como os subprocessos de restore já faziam. A versão fixada, os limites de metadata e a recusa de arquivos vazios continuam intactos; não há limpeza ou reescrita de cache para ultrapassar o gate.
66 testes locais focados: autorização de CNPJ real em PGlite com formatter divergente/remetente diferente do destinatário, auditoria derivada do próprio ator, revogação/tenant/ACL, handler Edge real com Auth e Storage sintéticos, preview inline, attachment e ausência de URL quando a auditoria falha, UI desktop/celular e regressões das versões de prova.

Fixture PostgreSQL nativa exige os sete usuários sintéticos, reproduz a recusa do writer legado e executa o novo writer com matrícula CNPJ, JWT/headers, permissões e histórico reais em rollback. Gate completo usa o mesmo banco do smoke. O mock do handler não prova a câmera, um JWT real ou o Storage hospedado; esses limites não são apresentados como teste autenticado do cliente produtivo. Evidência final de CI, SQL, Edge e alias será salva nos artefatos privados de release.

## Operação
Atualizar a página e abrir Canhotos. Buscar a nota; Visualizar canhoto abre a imagem em outra aba e Baixar salva o arquivo. Permitir a nova aba quando o navegador bloquear. Arquivo pendente indica que ainda não há imagem anexada àquela nota; não será usado o canhoto de outra nota.
