# Log de release — Portal por CNPJ e primeiro acesso

## Identidade e estado

- Responsável: Codex; alvo autorizado: AGVLog / qcvnsdrbcchaxvawcngk.
- Base publicada conferida: 49daa0c146b19a00ad89438397574d71cebde16c (PR43).
- Estado: candidato em testes; publicação depende dos dez jobs do Quality gate e conferência SQL/Edge/Vercel. Resultados finais serão anexados ao PR e ao artefato privado para não alterar o SHA ensaiado.
- Trabalho em checkout isolado em C:, conforme autorização explícita anterior do usuário para esta operação. A coordenação histórica em F: não está disponível e pertence à auditoria anterior; fontes e serviços desse trabalho foram preservados.

## Contrato e risco aceito

O usuário pediu e confirmou CNPJ e os quatro primeiros dígitos para o primeiro acesso, com criação obrigatória de senha. Esse código é previsível; foi informado ao usuário antes da confirmação. Ele serve apenas para iniciar a criação da senha, nunca como senha do Supabase Auth e nunca produz sessão ou acesso a dados.

O administrador libera individualmente o cadastro em Equipe e acessos → Acessos do Portal → Acesso do cliente por CNPJ. Não há cadastro público automático, alteração de senhas existentes nem migração dos convites por e-mail. Cada CNPJ aponta a um cadastro explícito; um cadastro homônimo não ganha acesso por semelhança de nome. Duplicidade de CNPJ em outro cadastro é recusada para revisão do administrador.

A senha definitiva tem pelo menos oito caracteres, não pode ser o CNPJ e respeita o limite bcrypt de 72 bytes e a política do Auth. O domínio sintético identifica o login e não recebe e-mail. Para esquecimento de senha a tela orienta procurar a operação; a recuperação por e-mail dos usuários existentes permanece igual. Não foi criado envio de credenciais a terceiros.

O novo acesso nasce com vínculo full ao CNPJ e permissões somente de consulta, sem financeiro, criação de coleta, ocorrência, posição ao vivo ou contato de motorista; download de documentos autorizado. A operação pode administrar as permissões na lista de acessos existente. Toda consulta continua sujeita às RLS/RPCs e ao escopo de cliente já publicado.

## Banco, concorrência e compatibilidade

- Forward novo: 20261130193154_portal_cnpj_first_access.sql, manifesto próprio encadeado ao manifesto do chat, preservando os 13+13+20 arquivos congelados.
- Enrollment privado com RLS, sem SELECT de anon/authenticated/service_role; helpers privados e wrappers públicos SECURITY INVOKER com ACL explícita.
- Liberação exige membro owner/admin ativo do tenant. A ativação revalida CNPJ, cliente ativo e quem autorizou.
- Reserva serializada por linha, cinco tentativas por janela de quinze minutos, nonce único de dois minutos, limpeza CAS e retomada após expiração. Falhas de credencial retornam sem exception para persistir o contador.
- BEFORE exclusivo do domínio CNPJ verifica a reserva e senha Auth presente antes de o guard de convite remover o nonce. AFTER exclusivo, após o attach existente, consome a reserva na mesma transação da identidade e do acesso. Nenhum guard existente foi substituído.
- A criação usa o contrato prepare_auth_invite_v2 e createUser; não reduz a política global de senhas, não confia em user_metadata para autorização e não entrega JWT de bootstrap.
- Retorno compatível: frontend anterior ignora enrollments; nenhum usuário existente foi alterado. Se necessário, retirar o novo botão/endpoint e preservar as contas/documentos criados. Não apagar enrollments/identidades nem restaurar senhas iniciais para fazer rollback.

## Edge e ordem de publicação

Nova função portal-cnpj-activate, verify_jwt=false porque valida sua credencial de enrollment; não recebe nem expõe a chave de serviço. Método POST, origem explícita, limite de payload, Cache-Control no-store, respostas sem senha/nonce/tokens. Dependências fechadas: handler, credenciais, cors e deno.json com SDK fixado. create-team-member v94 foi recuperada e comparada como referência; ela e seus módulos publicados não serão republicados.

Ordem: gate completo → reconferir ledger/contratos → forward específico (sem db push) → ACL/trigger/advisors → nova Edge → frontend → release.json/contrato negativo público. Sem criar conta de cliente real ou emitir documento fiscal como teste.

## Validação

- PGlite executa o forward inteiro com o guard e o attach de convite reais em fixtures sintéticas: sem acesso antes da senha, transação atômica, escopo somente consulta, throttling, replay, corrida/reserva obsoleta, CAS, permissões e tenant divergente.
- Testes UI/handler cobrem primeiro acesso, confirmação, retry após login falhar, acesso subsequente, normalização, senha, origem, payload e ocultação de credenciais.
- Quality gate inclui teste novo contra GoTrue real no stack CI descartável e exclusivo após os E2E: liberação administrativa, ausência de sessão/dados com quatro dígitos, corrida de ativação, senha definitiva, acesso ao cliente correto, isolamento de tenant e recusa de replay.
- Nenhuma execução local sintética será descrita como smoke autenticado de cliente real em produção. Esse último depende da validação operacional do usuário após liberação do cadastro desejado.

## Achado adicional confirmado no preflight de consulta

O banco tinha 2.568 clientes ativos com CNPJ pontuado e nenhuma das 1.566 notas ativas guardava pontuação no CNPJ do remetente. Os helpers fiscais legados comparavam os textos literalmente; os leitores selecionados também restringiam a nota ao destinatário (`fd.client_id`), ocultando as notas de um remetente.

A extensão nova `private.portal_cnpj_document_scope` só reconhece enrollment ativado do usuário real, no tenant e cliente selecionados, com CNPJ exato normalizado e permissão específica de visualização/financeiro/download. Os três helpers públicos preservam sua consulta original e acrescentam somente esse escopo autorizado. Não muda o comportamento de contas antigas sem enrollment. Os leitores de Mercadorias, Documentos, Canhotos e indicadores mantêm os guards existentes e aceitam esse mesmo escopo quando o cadastro selecionado é o remetente. OID, ACL, owner, defaults e search_path existentes são preservados pelo patch de definições reconhecidas. Sem alterações nas notas ou nos cadastros para remover máscaras.

A fixture PGlite executa os três helpers SQL reais e uma projeção mínima do leitor, com o `_portal_assert_client_access` real; esse leitor reduzido testa a transformação do predicado e não substitui os RPCs completos. O teste GoTrue do CI foi ampliado com cliente pontuado, NF sintética cujo destinatário é outro cadastro, leitura por Mercadorias/Documentos/resumo, valor financeiro oculto e recusa de outro cliente selecionado. São 29 testes focados aprovados na versão final.

Para contas com enrollment, o escopo novo é autoritativo: não há fallback para um vínculo legado que permitiria consultar nota arquivada ou cadastro cujo CNPJ foi alterado. Contas sem enrollment continuam usando exatamente a consulta anterior. O índice de usuário evita varrer os enrollments a cada nota. Validação final local: 30 testes específicos e 18 contratos de configuração (48 ao todo), mais aplicação do forward sobre as nove definições reais recuperadas do banco em PGlite isolado; todas aprovadas. O ensaio das definições confirma a transformação de catálogo; a execução completa dos leitores continua sendo exigida no teste GoTrue do CI.
