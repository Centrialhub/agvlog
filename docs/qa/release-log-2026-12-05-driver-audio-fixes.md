# Correções dos relatos do motorista — 05/12/2026

Base publicada: 3e3719691cb76be885c50e964a7812b2763522fe. Candidato em codex/driver-audio-fixes-20261205.

## Resultado
- Fotos: persistência durável dos bytes originais, digitalizados e anexos antes de liberar o formulário. O envio continua em segundo plano; somente o ACK do servidor confirma a entrega. Falha de armazenamento mantém o formulário. Mantidos identificador, limites de repetição e revisão de falhas permanentes.
- Chat: aviso global no app aberto, som sujeito à autorização do navegador e resposta na conversa do agente correto. Troca de usuário/empresa limpa a interface; armazenamento local guarda somente identificadores de mensagens dispensadas.
- Ocorrências: recuperação periódica e ao retornar ao app, sem duplicar o envio concorrente. Erros definitivos aparecem como não enviados, com acesso à sincronização.
- Administração: relatos do motorista também aparecem em Falta de Mercadoria e Relatórios de Ocorrências. Texto copiável preserva a descrição, produtos e quantidades efetivamente informados, sem criar cobrança ou aprovação automática.

## Evidências e limites
Testes focados de fila, armazenamento, concorrência, notificações, escopo, texto e telas administrativas; typecheck, lint e build verificados antes do push. Os dois componentes globais continuam incluídos no manifesto de recursos do motorista. Fixture SQL transacional no seed sintético de sete usuários executa envio, repetição e leitura administrativa; nenhuma entrega real é gerada.

Não foi localizado um identificador da ocorrência antiga mencionada no áudio; não se afirma recuperação daquele registro. Não há alteração de esquema, função publicada, RLS ou Storage. Nenhuma mensagem real, emissão fiscal ou cancelamento é usado como teste.

## Promoção e retorno
Exigir validate, oito shards unitários e database-and-e2e no mesmo candidato; registrar SHA, execução e alias público na evidência da publicação. Conferência autenticada final depende de sessão disponível. Retorno pelo frontend anterior; formato persistido da fila permanece compatível, preservando os bytes e pedidos pendentes.

## Operação
Abra Falta de Mercadoria ou Relatórios de Ocorrências, expanda o relato recebido e use Copiar texto. No app aberto, use Responder no aviso da operação e habilite o som se solicitado. Ao confirmar uma entrega com foto, aguarde a indicação de registro salvo; acompanhe a sincronização até a confirmação do servidor.
