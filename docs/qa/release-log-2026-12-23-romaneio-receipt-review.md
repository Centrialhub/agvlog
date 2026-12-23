# Romaneio, conferência e acesso à correção do canhoto — 2026-12-23

## Problemas e evidência
- Imagens: colunas de municípios desalinhadas, total final em linha corrida e cidade retirada ainda no título da carga.
- Vídeo anexado de 4,43 s inspecionado sem áudio: Conferida marcada; Rec. Canhoto vazia; não mostra tentativa de salvar. Consulta somente leitura das três notas legíveis encontrou rec_canhoto ausente e nenhum audit de conferência administrativa. Não há evidência de gravação confirmada apagada nessas três notas; não foi feita marcação em nome do usuário.
- Mensagem adicional: operador precisa corrigir foto após finalização da carga pelo computador. Reutilizada a ação existente de substituição no módulo Canhotos; caso específico ainda aguarda número da NF/carga.

## Alterações e invariantes
- Grade fixa de nove colunas compartilhada por todos os municípios e pela tabela de totais da carga. Quebra de texto; cidades seguem no fluxo e cargas diferentes continuam separadas por página.
- Para cargas com número, título deriva dos municípios das notas efetivamente impressas, sem reaproveitar destino antigo. Planejamento sem número mantém nome configurado.
- Salvar cabeçalho abre a revisão de notas quando há rascunhos, em vez de ignorar suas marcações. Sem rascunhos, fluxo anterior do cabeçalho preservado. Se houver conflito ou pedido sem confirmação, continua bloqueando o envio. Confirmação explícita, motivo, revisão e idempotência permanecem obrigatórios. Cabeçalho e conferência continuam transações separadas; a interface explica essa distinção.
- Atalho Corrigir foto do canhoto nas notas com resultado final abre /delivery-receipts em outra aba com NF e carga. Filtros iniciais validados; empresa e permissões continuam impostas pelas consultas e RPCs existentes. O operador escolhe Substituir arquivo e justifica a alteração. Arquivo anterior permanece histórico, nova versão exige validação; nenhuma baixa reaberta.
- Sem migração, Edge Function ou DML. Sem simular entrega, foto, recebimento físico, pagamento ou autoria real.

## Validação
- 69 testes distintos em 7 arquivos passaram: metadata frontend com PostgreSQL/PGlite real, drafts/outbox, renderer, volumes, página Canhotos e contratos de operações existentes. Repetição final dos 9 testes metadata frontend passou após revisão do texto.
- 5 testes Chromium/PDF passaram, incluindo coordenadas das nove colunas entre municípios e totais finais; paginação e ausência de folha extra preservadas.
- ESLint arquivos do delta: zero erros.
- Build final: passou em 21,16 s.
- Typecheck completo executado após alteração de refs/romaneio: 25 erros de baseline fora dos arquivos alterados; não é gate global verde. Alteração posterior dos filtros/atalho validada por testes e build. Sem gate completo hospedado nem smoke autenticado no ambiente final.

## Coordenação e retorno
Base origin/main 30a674c3; branch isolada codex/romaneio-receipt-review-20261223, autorização de continuidade no checkout acessível. F indisponível; fontes e arquivos não relacionados preservados e fora do stage. Retorno por reversão do delta de frontend: nenhum formato persistido novo ou alteração de banco. Mantidos outbox, RLS e gates de estado obsoleto.

## Publicação
Pendente de verificação do alias e artefatos servidos.
