# Release — retirada operacional de nota e seleção de NF — 01/12/2026

Base: 5f59dd426c67bf9fd94ed7964ef1139b860dfc89. Trabalho em checkout isolado C: autorizado anteriormente. Alvo AGVLog/qcvnsdrbcchaxvawcngk. Estado: candidato, aguarda dez jobs Quality gate antes de publicação.

## Problemas e comportamento

A realocação renderizava um cartão para cada produto XML da mesma NF e permitia seleção incompleta quando a busca ocultava outros produtos. Agora há uma linha por UUID fiscal, com todos os IDs de produto preservados na seleção e nos totais físicos. NFs de mesmo número com UUIDs diferentes continuam distintas. O filtro de fornecedor foi incluído nas notas da carga, junto aos filtros existentes.

O bloqueio fiscal do print foi confirmado em consulta somente leitura: notas confirmadas em carga planejada sem viagem, com CT-es autorizados sem vínculo próprio de carga. A retirada operacional exige preservar a emissão. O forward novo permite detach somente quando a carga segue planejada/sem viagem, não há tentativa ativa, a nota está confirmada e o CT-e autorizado/emitido pertence ao mesmo tenant, vincula essa NF e não referencia uma carga. NFS-e e resultados finais continuam protegidos. Dados e identidade dos registros fiscais não são alterados. A inclusão posterior usa a exceção de attach já publicada.

O classificador é privado, SECURITY INVOKER, sem grants a navegadores ou serviço. Autorização, idempotência, revisão CAS, evidências de entrega e locks do writer existente permanecem. As linhas de CT-e/catálogo também são bloqueadas antes da revisão/alteração. O contexto expõe a elegibilidade para explicar a ação antes de confirmar. A confirmação continua exigindo motivo. Recusas conhecidas aparecem dentro da janela, evitando a sobreposição de alertas.

## Validação e publicação

Teste PGlite executa writer, snapshot, autorização e idempotência reais; usa o DO de attach da migração histórica publicada como preparação parcial e depois aplica o forward novo completo. Exercita retirar, reincluir em outra carga, replay, estado fiscal obsoleto e resultados finais protegidos, comparando os registros fiscais completos antes/depois. A fixture SQL no Quality gate executa o mesmo ciclo no baseline completo, é descartável e termina em rollback. Não há emissão/cancelamento fiscal de teste ou movimentação de dados de clientes reais.

O gate completo exige validate, oito shards e database-and-e2e. Fontes/manifestos congelados são preservados; manifesto adicional próprio. Ordem de liberação: conferir versão e contratos ativos, aplicar somente o forward revisado, conferir ACL/identidade/condições fiscais e publicar frontend. Não usar db push no ledger divergente. Evidência final será anexada ao PR/artefato privado sem mudar o SHA testado.

Retorno compatível: manter forward e histórico; frontend antigo ignora a coluna adicional do contexto. Comandos antigos com revisão pendente podem exigir atualização, sem replay automático; respostas idempotentes anteriores continuam válidas. Em incidente, retirar o novo frontend/fluxo e manter os dados fiscais; não limpar CT-es ou retornar campos de emissão a nulo.

Entrega operacional: guia com passos de Retirar da carga → Puxar NF em outra carga planejada; Mover cargas para seleção completa da NF; filtro de fornecedor. Situações fora do planejamento ou com entrega devem ser revisadas no fluxo específico e não recebem promessa de retirada irrestrita.

## Complemento de segurança exigido pelo gate em 01/12

O primeiro run foi interrompido pelo npm audit por avisos publicados/atualizados no dia: React Router e cross-spawn. Foram alteradas somente as resoluções necessárias: react-router-dom/react-router 7.18.5, cross-spawn 7.1.2 e o patch transitivo set-cookie-parser 2.7.3. Permanecem as bibliotecas major atuais, os backports vendorizados e o limite original do audit. `npm audit --audit-level=high --package-lock-only` passou, sem avisos high/critical; os avisos moderate preexistentes continuam declarados. A instalação/teste das dependências novas será feita em checkout de validação separado, preservando o node_modules compartilhado original.

Referências: [React Router](https://github.com/advisories/GHSA-2rq8-3rm6-2w8f), [cross-spawn](https://github.com/advisories/GHSA-ghv9-86vm-4v8m).
