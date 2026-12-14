# Release — baixa do motorista e uploads legados — 2026-12-14

## Identidade e objetivo
- Base pública ae6012400772126c7f7713224de7132bfb7522b0, build 796689a31eee9bd2. Task isolada codex/driver-crash-upload-20261214.
- Relatos: Ramon encontra o ErrorBoundary ao abrir a baixa; Uran tem dois envios locais antigos com mensagem genérica de upload, sem confirmação.
- Escopo: frontend e recuperação local. Não alterar dados reais, outbox dos aparelhos, GPS, baixa, emissão, Auth/RLS, migrations ou funções Edge. Preservar fontes, tarefas e serviços alheios.

## Causas verificadas
- application_error_events registrou duas falhas boundary em /driver/deliveries às 11:26:49 UTC de 14/12: import dos arquivos DriverIncomingChatNotifications-DM0ij1S6.js e DriverOperationalSyncAgent-Ws4IvaMv.js. Consulta pública desses caminhos devolve HTTP200 com text/html, não JavaScript: assets de versão antiga indisponíveis, recebendo fallback HTML do site.
- DriverLayout carregava ambos os serviços por React.lazy sem o adaptador de recuperação das rotas. Falha de um serviço no fundo derrubava a tela inteira.
- A recuperação de upload rejeitava registros antigos com mensagem genérica quando nenhum status/código havia sido preservado. Erros FunctionsFetchError do SDK também eram embrulhados sem código de rede. Recuperação de um 503 com código storage_unavailable era recusada pela lista de códigos transitórios.
- O caso específico do Uran só pode ser confirmado no aparelho: não temos as fotos/outbox locais. Logs de funções no recorte 10:00–15:00 UTC de 14/12 registraram 337 uploads201 e30 uploads200; isso comprova recebimento de outras requisições, não envio das duas pendências do Uran. Issues críticos: security/performance/health completos, nenhum achado.

## Mudança
- Serviços de sincronização e aviso de chat passam a fazer parte da carga estática do layout, sem os dois imports tardios que falharam.
- ErrorBoundary delega falhas de chunk à recuperação limitada já existente. Um sucesso em outro import não apaga o marcador. Sem sessionStorage confiável, permanece recuperação manual para evitar loop. Identidade da tentativa usa release ou URL do entrypoint versionado quando o ambiente não injeta VITE_APP_RELEASE.
- Upload preserva os códigos de rede/relay. Recuperação explícita admite o formato legado exato sem status/código, com data válida, e os códigos de indisponibilidade conhecidos. Não adiciona repetição automática para esse erro legado.
- Reenvio mantém UUID, bytes, hashes, contadores e caminhos já confirmados. ACL, autenticação, revisão de documento, cooldown, limite24 tentativas e conflitos de integridade permanecem. Só ACK validado confirma a baixa e remove o pedido.

## Verificações
- 106 testes passaram em driverDeliverySubmission, navigationChunkRecovery, AppErrorBoundary e driverPwaContract, incluindo os novos cenários de recuperação explícita e código/permissão/hash.
- 3 testes adicionais passaram em secureUploadMobileDeadline, incluindo classificação dos erros reais do SDK e deadline60s.
- ESLint focado e git diff --check passaram. Mensagens de erro deliberadas do JSDOM são da fixture do ErrorBoundary; testes passaram.
- Build em execução; resultado e identidade pública serão registrados abaixo.
- Sem gate completo ou smoke autenticado nos aparelhos. Não afirmar que os dois envios do Uran já foram recebidos.

## Publicação e retorno
Banco e Edge permanecem como estavam; secure-upload ativo v35 foi lido para diagnóstico, não publicado. Retorno do frontend para ae601240 é compatível com o formato local persistido; não há alteração de schema/outbox nem descarte de evidências.

## Orientação aos usuários
Ramon: com internet, tocar Recarregar aplicação na tela de erro; usar Atualizar se aparecer atualização. Uran: após atualizar, Mais → Sincronização → Sincronizar agora, para recuperar os mesmos pedidos salvos. Não limpar cookies, dados do site, armazenamento ou reinstalar antes de confirmar todas as pendências no servidor.
- Build final: passou em 29.72s, com avisos existentes de tamanho de chunks. Verificação dos artefatos públicos pendente da publicação.
