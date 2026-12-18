# Log de release — complementação de fotos por autorização de carga — 2026-12-18

## Contrato e autorização

- Branch `codex/driver-load-photo-supplements-20261218`; base pública `5224cf6e3a44351b1b2f6287c7fbc038d1af120e`. Usuário autoriza explicitamente devolver uma carga atribuída ao motorista para ele localizar a NF e acrescentar a foto, sem alterar baixas. Publicação/checkout C: autorizados nesta sequência após indisponibilidade comunicada do coordenador F: histórico; nenhum serviço/fonte do revisor usado.
- Na primeira leitura, carga solicitada estava pronta sem viagem/baixas. Houve nova operação externa durante o atendimento. Antes da autorização complementar, estado foi recapturado; a liberação preservou esse estado recente. Não foi fabricada viagem, chegada, resultado, recebimento ou identidade de outro usuário.
- Caminho dedicado Fotos complementares em Cargas e Entregas, independente da lista de viagens. Só mostra cargas com autorização explícita, motorista ativo atribuído e prazo vigente. Motorista escolhe nota da carga, fotografa ou seleciona imagem. Operador visualiza anexos nos detalhes da carga, em modo leitura. Anexo não muda a baixa nem substitui o resultado auditado.

## Banco, acesso e retenção

- Duas migrations novas criadas por CLI migration new e alinhadas às versões aplicadas pelo conector: `20261218183607_driver_load_photo_supplements` e forward `20261218183851_enforce_photo_supplement_active_tenant`. Não reescrita a primeira após aplicação; limite de empresa ativa acrescentado no forward antes da promoção frontend.
- Tabelas privadas load_access/photos com RLS; sem acesso direto authenticated/anon. Público expõe wrappers invoker; leitores/escritor privados definer usam search_path vazio, auth.uid, `private.is_request_tenant_member`, membership/driver atuais, autorização e atribuição da carga. Outro motorista, outra empresa, header ativo divergente, acesso expirado e documentos removidos falham sem inserir.
- Somente fotos append-only, UUID idempotente por empresa/ator, payload/path exatos no replay. Caminho contém empresa/ator/carga/documento/request; objeto deve existir em receipts, tipo imagem permitido e até 10 MB. Registros aceitos não podem sofrer UPDATE/DELETE.
- Retenção incorpora referências complementares ao predicado já publicado, preservando seu OID/ACL e todo corpo financeiro/operacional anterior. Baseline congelado em `driver-photo-retention-source-2026-12-18.sql`, MD5 de definição `9fd2eeef427b64a0d6dd19d0769e8e13`, prosrc `4a6e9c62da47b0a6289a5339b3c7649e`. Injeção estreita falha se baseline/marker divergir. ACL antes/depois `{postgres=X/postgres}`. O forward das duas funções novas também valida hashes antes de incluir empresa ativa.
- Verificado após aplicar: anon não executa registro; authenticated executa wrapper mas não insere tabela diretamente; ambas tabelas com RLS; zero issues críticos de segurança/performance/saúde antes e depois.
- Autorização operacional única criada por instrução do usuário para carga/motorista conferidos, com prazo de sete dias. Proveniência registrada como solicitação do atendimento; sem impersonar login real. DML somente na tabela nova de autorização, não em cargas/notas/baixas.
- Hash completo da carga antes/depois: `b8dc4356e4e7c43a4cea1825c2511632`; documentos antes/depois `3aae6549db710753db04fc47c622e88e`. Uma baixa e um comprovante existentes antes da autorização permaneceram iguais. Nenhuma foto real de teste foi enviada.

## Upload, resiliência e compatibilidade

- Reusa secure-upload ativo v35, bundle `9fed03d9b344c468ffdf654817adb6d504cb511f10ca6f069bbaaa553afa606f`, JWT verificado. Fonte ativa consultada: papel driver permitido em receipts, pasta genérica validada até seis segmentos, caminho servidor prefixado por empresa, upsert=false, MIME/bytes e quota existentes. Nenhuma Edge Function publicada/alterada.
- Foto/UUID persistem em IndexedDB separado antes do transporte. Caminho retornado persistido antes de registrar. Reenvio mantém UUID/corpo e não repete upload já conhecido. ACK tem escopo e identificação validados; foto local só é retirada depois desse ACK. Erros preservam pendências; um item recusado não bloqueia os demais.
- Web Lock serializa envios por ator/empresa; conta/empresa/carga recebem componente com chave própria. Mudança de sessão/unmount interrompe operações seguintes e não exibe rascunhos de outro usuário. Retorno online ou botão retoma envio; offline não é anunciado como confirmado.
- Se resposta do upload se perder antes do caminho ser conhecido, repetição pode deixar objeto não vinculado, mas a foto local continua preservada e o registro confirmado não duplica. Cleanup do motorista recusa a nova pasta; operadores/limpeza encontram retenção quando o anexo está registrado.
- API/estado de entregas e outboxes anteriores preservados. Nova base IndexedDB não altera sua versão/esquema. Retorno deve manter o leitor complementar e as duas migrations/retention; desabilitar uploads vencendo a autorização é preferível a remover dados ou voltar SQL. Não apagar cookies, storage, fotos, autorização histórica ou anexos aceitos para simular recuperação.

## Verificação e limites

- 85 testes em seis arquivos aprovados: sete SQL nativos (append sem alteração anterior, replay/mismatch, isolamento, empresa ativa, expiração, objeto obrigatório e imutabilidade), seis de protocolo/reenvio, três de UI e regressões existentes de cargas, entregas e conferência. Mocks adicionais nos testes antigos isolam o componente novo, cujos fluxos possuem testes próprios; assertions antigas preservadas.
- Um teste Chromium real de IndexedDB aprovado: bytes da foto, UUID e caminho sobrevivem ao reload; conta diferente não vê os registros. Config local de origem interceptada, sem servidor, sessão ou backend.
- ESLint focal aprovado; build final 29,15 s. Typecheck global: os mesmos 25 erros anteriores fora do delta, nenhum nos arquivos novos/alterados dessa rodada. Gate hospedado completo e smoke autenticado do motorista real não declarados aprovados.
- Fixtures SQL isoladas e descartáveis com atores sintéticos. Sem emissão fiscal, testes veiculares, réplica do revisor ou alteração financeira. Arquivos não rastreados de outras frentes ficam fora do stage.
- Após merge, verificar SHA em release.json, origem Supabase, chunks de driver/admin e status Vercel; só então comunicar publicação. A liberação no banco não atualiza por si uma aba antiga do celular.
