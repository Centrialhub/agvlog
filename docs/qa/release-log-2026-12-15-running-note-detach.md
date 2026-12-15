# Retirada de nota colocada na carga errada após despacho

Base: 1894c57be78734e297df9bc4b640a0713e7e0187. Estado: contrato SQL aplicado; publicação de frontend em andamento. A autorização persistente do usuário é corrigir, testar e publicar, reiterada expressamente em 15/12. Checkout C: isolado; fontes e serviços do revisor preservados. O coordenador F:/AGVLOG/agvlog.mjs continua indisponível, conforme registrado nos releases anteriores.

## Problema e contrato

O comando de retirada ainda encaminhava cargas em trânsito ao writer exclusivo de planejamento, gerando load_locked. Notas colocadas na carga errada precisam voltar para sem carga por correção de composição, sem criação de reentrega ou resultado fictício.

O mesmo comando autenticado change_load_documents(jsonb), com UUID de pedido, revisão CAS e motivo, agora chama um helper privado para retirada em viagem ativa. Somente documentos confirmados, sem tentativa anterior, NFS-e, comprovante ou resultado, em paradas pendentes sem chegada, saída ou evento são elegíveis. A retirada de toda a carga em viagem continua exigindo revisão administrativa da viagem. Grupos de notas válidas podem sair atomicamente; paradas compartilhadas permanecem ativas, e apenas paradas esvaziadas ficam canceladas no histórico. Dados e vínculos fiscais não são apagados. Auditoria conserva composição anterior e motivo; não são criadas ocorrências, tentativas, provas nem baixas.

Mantidos os locks do grafo por viagem/carga/paradas/documentos, tenant e papel operacional ativos, validação de composição após a retirada, triggers de totais e espelho, financeiro e permissões. O helper não é executável por anon, authenticated ou service_role. O formato do payload, do snapshot e do ACK permanece compatível; replay de ACK confirmado funciona após retorno ao wrapper anterior.

## Validação

- 60 testes passaram no conjunto runningTripNoteInclusionDatabase, documentChangesFrontendDatabase, documentChangesOutbox e documentChangeLockedHelp. Depois de acrescentar o cenário de duas notas e o rollback guardado, os 29 testes nativos do primeiro arquivo passaram novamente (61 casos distintos ao todo).
- PGlite descartável, atores e dados sintéticos; funções publicadas capturadas e constraint triggers financeiros reais. Reproduz load_locked antes da migration e executa o comando corrigido. Confere retirada, reinclusão em outra carga, duas notas atômicas, preservação de parada compartilhada, campos fiscais, viagem, auditoria, ausência de provas/tentativas falsas, repetição, revisão obsoleta, tenant, motorista, ACL, chegada, saída, comprovante, evento, resultado e NFS-e.
- ESLint dos arquivos alterados aprovado. Build aprovado em 31,92 s.
- O typecheck global já apresentava 25 erros fora do delta na base anterior; gate completo e smoke autenticado em aparelho não aprovados por esta validação. Não foram removidas notas reais como teste.

## Aplicação e retorno

Migration aplicada especificamente pelo MCP, sem db push: 20261215203514_detach_unvisited_running_note.sql. Nome local reconciliado com ledger, sem mudar o corpo aplicado.

Hashes conferidos no banco: public.change_load_documents = 4ddd97606921f79ca346eefaa8767518; private.detach_unvisited_running_note_v1 = 95fb686fd9fa8e1dd6cde75e14e898c5. A verificação somente leitura do grafo da carga relatada passou. Checks críticos security, performance e health completos e sem achados antes/depois.

Fonte anterior em running-note-detach-source-2026-12-15.json. Retorno SQL guardado em running-note-detach-rollback-2026-12-15.sql restaura somente o wrapper anterior; não desfaz correções operacionais válidas nem apaga auditoria ou ACKs. Helper privado fica inacessível à API após retorno. Frontend anterior: PR113. Nenhuma Edge Function alterada. Publicar/retornar frontend isoladamente não restaura o contrato SQL.

Não publicar os três rascunhos não rastreados preservados de tarefas anteriores.
