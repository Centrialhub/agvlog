# Baixa do motorista de qualquer local — 2026-12-03

Base cbd68c43bdfb19c8f18195d69996654d5414d066. Checkout isolado em C: e publicação previamente autorizados. Alvo qcvnsdrbcchaxvawcngk. Nenhuma emissão fiscal de teste ou alteração em serviços do revisor.

Política expressa do usuário: localização, chegada prévia e foto deixam de condicionar a baixa. Recebedor continua obrigatório para entregue/parcial; motivo e produtos/quantidades continuam obrigatórios conforme a ocorrência. Foto, digitalização e leitura pela IA continuam disponíveis como complemento. Não há nova captura de GPS no envio nem coordenadas fabricadas.

Forward incremental altera quatro funções com guardas de hash e ACL: chegada manual, writer interno de resultados, notas/ocorrências e validação dos anexos. Preserva autenticação, tenant, vínculo ao motorista, viagem iniciada, estados terminais, CAS, replay, snapshot fiscal, itens/quantidades e propriedade dos arquivos fornecidos. Rastreamento e geofences automáticas SSX permanecem intactos.

Registro sem foto armazena a confirmação do recebedor com evidência `receiver_declaration` e comprovante `missing`, sem fabricar upload, canhoto digital ou chegada no cliente. Quando houver foto, permanecem as verificações de qualidade, hash, caminho e objeto armazenado.

Validação: testes executando SQL real em PGlite com corpos anteriores preservados em arquivo versionado e forward real; fixture nativa PostgreSQL com checklist, custódia, início, chegada distante/sem GPS, baixa parcial e integral sem chegada/foto, replay, nome obrigatório, foto de outro tenant rejeitada e fechamento refletido em carga/viagem. Toda fixture é sintética e termina com rollback. pgTAP mantém a contagem de asserts; expectativas de proximidade mudam para a política autorizada, conservando negações de identidade/tenant e marcando chegada manual como não verificada.

Promoção: dez jobs do Quality gate no mesmo SHA, aplicação específica do forward, verificação de corpos/ACLs, merge, alias Vercel e backend. Não usar db push. Nenhuma Edge Function alterada.

Retorno: frontend anterior pode voltar a exigir foto/GPS sem corromper novos registros, mas os lançamentos sem foto existentes são válidos pela nova política e não devem ser apagados ou reinterpretados como uploads. Corpos anteriores preservados para revisão; restaurar suas exigências requer decisão operacional e compatibilidade dos registros pendentes. Evidência final será registrada no PR/artefato privado sem mudar o candidato ensaiado.
