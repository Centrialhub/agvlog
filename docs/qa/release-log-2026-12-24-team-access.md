# Log de release — acesso individual da equipe — 2026-12-24

## Identidade e estado

- Responsável: Codex. Branch `codex/team-access-20261224`, base pública `dec98197b72119357143575d5310f26249228721`.
- Alvo previsto: AGVLog, Supabase `qcvnsdrbcchaxvawcngk`.
- Estado: candidato preparado; **não promovido**. Gate completo ainda bloqueado. Nenhuma conta real, senha, e-mail, baixa ou política foi alterada para teste.
- Autorização anterior do usuário permite o checkout disponível; coordenador F:/AGVLOG indisponível. Isso não substitui os gates de estabilidade.

## Objetivo e contrato

Criar usuário interno com nome, e-mail e perfil, oferecendo link privado de ativação e mantendo convite por e-mail. O funcionário define a própria senha. Convite expirado apresenta recuperação; uma sessão administrativa já aberta nunca é alvo da atualização de senha.

Backend exige administrador ativo da empresa e mantém `prepare_auth_invite_v2` e seus triggers. Link regenerado somente para conta interna ainda não ativada, exclusiva da mesma empresa e perfil. Contas confirmadas usam redefinição por e-mail. Não há senha definida pelo administrador, cadastro público, ampliação de roles ou alterações SQL.

O erro exato dos convites anteriores não foi fornecido nem reproduzido com link real. Logs agregados não demonstram causa SMTP ou expiração. A correção cobre interpretação do callback, isolamento de sessão e alternativa sem entrega de e-mail; não comprova entrega real de mensagens.

## Estado anterior e retorno

- Frontend anterior: `dec98197b72119357143575d5310f26249228721`.
- Edge `create-team-member` anterior v94, JWT obrigatório; bundle completo preservado em `team-access-edge-v94/`. Hash publicado `ade91f0cdf17b6d3bcac14a67ce3fe2b13afa7e53c14bb99126f2386b6c4b61e`.
- Quatro definições Auth publicadas preservadas em `team-access-auth-before-2026-12-24.json`; nenhuma migração candidata.
- Retorno deve conservar leitor de ativação enquanto houver links emitidos válidos; desativar geração manual na interface antes de reverter backend. Não excluir identidades ou autorias anteriores.

## Gates e evidências locais

| Verificação | Resultado |
| --- | --- |
| Suíte focada de dez arquivos | 100 testes passaram; início 2026-12-24 12:57:28 UTC, duração 32,39 s |
| PGlite com quatro funções Auth publicadas | Execução nativa de prepare/cancel/triggers; isolamento, repetição, conta ativa/externa, perfis, falha de leitura e ausência de exclusão destrutiva |
| SDK Auth real com transporte sintético | verifyOtp e atualização usam identidade do convidado; sessão administrativa sintética preservada |
| Interface | Criar/copiar link, alternativa e-mail, pesquisa exata de usuário, callback expirado, retry e novo link na mesma aba |
| Deno check | Passou, sem lockfile gerado persistido |
| ESLint dos arquivos alterados | Passou |
| Build Vite | Passou; scanner de artefato público passou |
| Typecheck geral | Falhou: 25 erros fora dos arquivos alterados; não foram convertidos em skips nem ocultados |
| Orçamento App | 554653 bytes; acima de 500 KiB; +374 bytes sobre a referência anterior |
| validate / todos unit-tests / database-and-e2e | Sem aprovação completa do SHA candidato; promoção bloqueada |
| Smoke autenticado em staging e produção | Pendente; testes locais não substituem esse smoke |

Logs locais: `%TEMP%/agv-team-release-tests-20261224.log`, `agv-team-final2-typecheck-20261224.log`, `agv-team-release-build-20261224.log`.

A suíte usa usuários e banco descartáveis. Auth remoto e envio de e-mail são simulados; não há emissão fiscal ou modificação operacional. Consulta de issues publicada retornou zero críticos com cobertura de saúde, segurança e performance. Bundle v94 foi reconciliado integralmente antes da preparação do candidato.

## Decisão

Manter candidato separado para revisão. Publicação de Edge e frontend depende do Quality gate completo e smoke do mesmo candidato. A ordem prevista é contrato já existente → somente Edge create-team-member → frontend → conferência do alias, versão e fluxo. Nenhuma publicação desta tarefa foi realizada.

## Orientação após eventual publicação

Equipe → Criar usuário → nome, e-mail e perfil → criar acesso e copiar link. Enviar em particular ao colaborador, que escolhe a senha e passa a entrar com seu próprio e-mail. Convite pendente pode ser regenerado com o mesmo e-mail/perfil. Conta já ativada utiliza recuperação por e-mail. Operações antigas feitas no login compartilhado mantêm a autoria histórica original.
