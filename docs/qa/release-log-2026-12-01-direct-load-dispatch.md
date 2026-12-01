# Release — confirmação direta do despacho — 01/12/2026

Base publicada e verificada no alias: a370558d17192ff9e58c671263434b3c5507445e. Backend AGVLog/qcvnsdrbcchaxvawcngk. Checkout isolado C: autorizado previamente. Estado: candidato; promover somente depois dos dez jobs Quality gate aprovados no mesmo SHA.

## Defeito e contrato

Consulta somente leitura confirmou carga ready, com motorista e veículo, sem viagem: 645 produtos/50 notas e um rascunho contendo apenas load_ids/loads, sem stops. O preparador estrito recusava esse rascunho e deixava a janela de despacho sem paradas.

O botão principal agora pede confirmação com o motorista/placa já salvos. Após confirmar, relê a carga e os produtos, recusa falha de leitura ou troca de pessoal, prepara a distribuição completa e envia pela mesma RPC dispatch_planned_route_v3/outbox. Não altera permissões, writer SQL, contratos fiscais, eventos de motorista ou recovery. Revisão detalhada continua disponível separadamente.

Somente no fluxo direto, um rascunho individual vazio/incompatível é recomposto pelas notas atuais, conservando seu id/version para conferir alteração concorrente e convertê-lo pela API existente. Planejamento completo mantém sequência e pontos; rascunhos de múltiplas cargas ou ambíguos continuam exigindo a rota completa. Não há divisão silenciosa dessas rotas.

O despacho direto usa pontos já verificados e os endereços documentais. Não chama o provedor de geocoding. Confirmação informa que pontos pendentes serão confirmados em campo; cada pendência recebe justificativa auditável no payload, coordenadas nulas e fonte legacy_coordinates. Não fabrica precisão ou marca geofence como verificado. O fluxo detalhado conserva suas regras de edição/pesquisa.

## Verificação e retorno

Regressões de preparação: rascunho vazio com identificação preservada, composição alterada com todas as notas, plano completo preservado, fornecedor externo não chamado, múltiplas cargas protegidas. Interface real com transporte isolado: apenas confirmação, cancelamento sem envio, falha na releitura impede envio, payload com pessoal salvo e documentos completos. Testes anteriores do editor continuam cobrindo o editor opcional explicitamente.

Executar typecheck, testes focados, lint, build e Quality gate completo. Sem testes fiscais ou movimentação da carga real. Evidência final no PR/artefato privado sem alterar o SHA testado. Sem migração ou Edge Function neste release. Retorno: promover frontend anterior; payload novo usa o contrato existente e dados continuam legíveis pelo frontend anterior.

Instrução operacional: salvar motorista e placa na carga, clicar Despachar, conferir os dados e clicar Sim, despachar. Não é preciso sair para Roteirização nem editar cada endereço.
